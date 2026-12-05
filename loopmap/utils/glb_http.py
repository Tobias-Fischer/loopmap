# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""HTTP compression for the Gradio viewer's GLB responses."""

import math

from starlette.datastructures import Headers, MutableHeaders
from starlette.middleware.gzip import GZipMiddleware
from starlette.types import ASGIApp, Message, Receive, Scope, Send


def _parse_quality(params: str) -> float | None:
    for param in params.split(";"):
        name, sep, raw = param.partition("=")
        if sep and name.strip().lower() == "q":
            try:
                quality = float(raw.strip())
            except ValueError:
                return None
            if not math.isfinite(quality) or not (0.0 <= quality <= 1.0):
                return None
            return quality
    return 1.0


def _accepts_gzip(value: str) -> bool:
    explicit_q: float | None = None
    wildcard_q: float | None = None
    for token in value.split(","):
        coding, _, params = token.partition(";")
        name = coding.strip().lower()
        if name not in ("gzip", "x-gzip", "*"):
            continue
        quality = _parse_quality(params)
        if quality is None:
            continue
        if name == "*":
            wildcard_q = (
                quality if wildcard_q is None else max(wildcard_q, quality)
            )
        else:
            explicit_q = (
                quality if explicit_q is None else max(explicit_q, quality)
            )
    if explicit_q is not None:
        return explicit_q > 0.0
    if wildcard_q is not None:
        return wildcard_q > 0.0
    return False


class GLBGZipMiddleware:
    """Compress eligible GLB responses without changing the files on disk."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app
        self.gzip = GZipMiddleware(app, minimum_size=4096, compresslevel=1)

    async def __call__(
        self, scope: Scope, receive: Receive, send: Send
    ) -> None:
        method = scope.get("method")
        if scope["type"] != "http" or method not in ("GET", "HEAD"):
            await self.app(scope, receive, send)
            return
        root_path = scope.get("root_path", "").rstrip("/")
        path = scope["path"]
        if root_path and path.startswith(root_path + "/"):
            path = path[len(root_path) :]
        elif root_path and path == root_path:
            path = ""
        headers = Headers(scope=scope)
        if (
            not path.startswith("/gradio_api/file=")
            or not path.endswith(".glb")
            or "range" in headers
        ):
            await self.app(scope, receive, send)
            return

        async def send_variant(message: Message) -> None:
            if message["type"] == "http.response.start":
                response = MutableHeaders(scope=message)
                vary = response.get("vary", "").lower().split(",")
                if not {"accept-encoding", "*"}.intersection(
                    map(str.strip, vary)
                ):
                    response.add_vary_header("Accept-Encoding")
                etag = response.get("etag")
                # The compressed representation can't reuse a strong tag
                # for the uncompressed bytes.
                if (
                    etag
                    and not etag.startswith("W/")
                    and response.get("content-encoding") == "gzip"
                ):
                    response["etag"] = "W/" + etag
            await send(message)

        accept_encoding = ",".join(headers.getlist("accept-encoding"))
        if method == "HEAD" or not _accepts_gzip(accept_encoding):
            await self.app(scope, receive, send_variant)
            return
        # Starlette matches the literal token. Normalize it only after parsing
        # the client's preference, so gzip;q=0 never gets compressed.
        scope = dict(scope)
        scope["headers"] = [
            (key, value)
            for key, value in scope["headers"]
            if key != b"accept-encoding"
        ] + [(b"accept-encoding", b"gzip")]
        # Send file bytes through gzip even when the server offers zero-copy.
        scope["extensions"] = {
            key: value
            for key, value in scope.get("extensions", {}).items()
            if key != "http.response.pathsend"
        }
        await self.gzip(scope, receive, send_variant)
