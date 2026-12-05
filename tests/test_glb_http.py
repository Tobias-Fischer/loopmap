# Copyright (c) Meta Platforms, Inc. and affiliates.
# All rights reserved.
#
# This source code is licensed under the license found in the
# LICENSE file in the root directory of this source tree.

"""Summary of tests in this file:

- test_glb_gzip_is_lossless: GLB gzip transfers decode to the original bytes
  and vary by encoding.
- test_glb_respects_accept_encoding: unsupported and q=0 encodings stay
  uncompressed while still advertising `Vary: Accept-Encoding`.
- test_glb_ranges_and_other_formats_are_unchanged: byte ranges and non-GLB
  formats stay uncompressed.
- test_glb_head_adds_vary_without_compression: HEAD requests on GLB paths carry
  `Vary: Accept-Encoding` without compressing an empty body.
- test_glb_accepts_x_gzip_and_rfc9110_multi_entry_quality: `x-gzip`, wildcards,
  and multi-entry `Accept-Encoding` quality precedence follow RFC 9110.
- test_glb_root_path_normalization: trailing-slash `root_path` values match
  mounted GLB paths without falsely stripping sibling prefixes.
"""

import gzip
from pathlib import Path

import pytest


@pytest.fixture
def glb_server(tmp_path: Path):
    pytest.importorskip("fastapi")
    from fastapi import FastAPI
    from fastapi.responses import FileResponse
    from fastapi.testclient import TestClient

    from loopmap.utils.glb_http import GLBGZipMiddleware

    payload = b"glTF" + bytes(range(256)) * 512
    file = tmp_path / "scene.glb"
    file.write_bytes(payload)
    app = FastAPI()
    app.add_middleware(GLBGZipMiddleware)

    @app.api_route("/gradio_api/file={name}", methods=["GET", "HEAD"])
    def asset(name: str):
        return FileResponse(file, filename=name)

    with TestClient(app) as client:
        yield client, payload


def test_glb_gzip_is_lossless(glb_server):
    client, payload = glb_server
    with client.stream(
        "GET", "/gradio_api/file=scene.glb", headers={"Accept-Encoding": "GZIP"}
    ) as result:
        assert result.status_code == 200
        assert result.headers["Content-Encoding"] == "gzip"
        assert result.headers["Vary"].lower() == "accept-encoding"
        assert result.headers["ETag"].startswith("W/")
        assert 'filename="scene.glb"' in result.headers["Content-Disposition"]
        encoded = b"".join(result.iter_raw())
    assert len(encoded) < len(payload)
    assert gzip.decompress(encoded) == payload


@pytest.mark.parametrize(
    "encoding",
    [
        "identity",
        "br",
        "br, gzip;q=0",
        "x-gzip;q=0",
        "gzip;q=0, *;q=1",
        "*;q=0",
        "gzip;q=nan",
    ],
)
def test_glb_respects_accept_encoding(glb_server, encoding):
    client, payload = glb_server
    result = client.get(
        "/gradio_api/file=scene.glb", headers={"Accept-Encoding": encoding}
    )
    assert result.status_code == 200
    assert "Content-Encoding" not in result.headers
    assert result.headers["Vary"].lower() == "accept-encoding"
    assert not result.headers["ETag"].startswith("W/")
    assert result.content == payload


def test_glb_ranges_and_other_formats_are_unchanged(glb_server):
    client, payload = glb_server
    result = client.get(
        "/gradio_api/file=scene.glb",
        headers={"Accept-Encoding": "gzip", "Range": "bytes=0-4095"},
    )
    assert result.status_code == 206
    assert "Content-Encoding" not in result.headers
    assert result.content == payload[:4096]
    result = client.get(
        "/gradio_api/file=scene.npz", headers={"Accept-Encoding": "gzip"}
    )
    assert result.status_code == 200
    assert "Content-Encoding" not in result.headers
    assert result.content == payload


def test_glb_head_adds_vary_without_compression(glb_server):
    client, _ = glb_server
    result = client.head(
        "/gradio_api/file=scene.glb", headers={"Accept-Encoding": "gzip"}
    )
    assert result.status_code == 200
    assert result.headers["Vary"].lower() == "accept-encoding"
    assert "Content-Encoding" not in result.headers
    assert result.content == b""


@pytest.mark.parametrize(
    "encoding",
    [
        "x-gzip",
        "x-gzip;q=0.5",
        "gzip;q=0, gzip;q=1",
        "gzip;q=1, gzip;q=0",
        "gzip;q=0, x-gzip;q=0.8",
        "gzip;q=invalid, gzip;q=0.5",
        "*;q=0.5",
    ],
)
def test_glb_accepts_x_gzip_and_rfc9110_multi_entry_quality(
    glb_server, encoding
):
    client, payload = glb_server
    with client.stream(
        "GET",
        "/gradio_api/file=scene.glb",
        headers={"Accept-Encoding": encoding},
    ) as result:
        assert result.status_code == 200
        assert result.headers["Content-Encoding"] == "gzip"
        assert result.headers["Vary"].lower() == "accept-encoding"
        assert result.headers["ETag"].startswith("W/")
        encoded = b"".join(result.iter_raw())
    assert gzip.decompress(encoded) == payload


@pytest.mark.parametrize("root_path", ["/demo/", "/", "/demo"])
def test_glb_root_path_normalization(tmp_path: Path, root_path: str):
    import asyncio

    pytest.importorskip("fastapi")
    from fastapi import FastAPI
    from fastapi.responses import FileResponse
    from fastapi.testclient import TestClient

    from loopmap.utils.glb_http import GLBGZipMiddleware

    payload = b"glTF" + bytes(range(256)) * 512
    file = tmp_path / "scene.glb"
    file.write_bytes(payload)
    app = FastAPI()
    app.add_middleware(GLBGZipMiddleware)

    @app.get("/gradio_api/file={name}")
    def asset(name: str):
        return FileResponse(file, filename=name)

    with TestClient(app, root_path=root_path) as client:
        with client.stream(
            "GET",
            "/gradio_api/file=scene.glb",
            headers={"Accept-Encoding": "gzip"},
        ) as result:
            assert result.status_code == 200
            assert result.headers["Content-Encoding"] == "gzip"
            encoded = b"".join(result.iter_raw())
        assert gzip.decompress(encoded) == payload

    # Direct ASGI scope where path includes a trailing-slash root_path prefix.
    async def inner(scope, receive, send):
        await send(
            {
                "type": "http.response.start",
                "status": 200,
                "headers": [(b"content-type", b"model/gltf-binary")],
            }
        )
        await send({"type": "http.response.body", "body": payload})

    middleware = GLBGZipMiddleware(inner)
    prefix = root_path.rstrip("/")
    sent: list[dict] = []

    async def run_request(full_path: str) -> tuple[dict[bytes, bytes], bytes]:
        sent.clear()
        scope = {
            "type": "http",
            "method": "GET",
            "root_path": root_path,
            "path": full_path,
            "headers": [(b"accept-encoding", b"gzip")],
        }

        async def receive():
            return {"type": "http.request", "body": b"", "more_body": False}

        async def send(message):
            sent.append(message)

        await middleware(scope, receive, send)
        start = next(m for m in sent if m["type"] == "http.response.start")
        body = b"".join(
            m.get("body", b"")
            for m in sent
            if m["type"] == "http.response.body"
        )
        return {k.lower(): v for k, v in start["headers"]}, body

    headers, body = asyncio.run(
        run_request(f"{prefix}/gradio_api/file=scene.glb")
    )
    assert headers.get(b"content-encoding") == b"gzip"
    assert gzip.decompress(body) == payload
    if prefix:
        other_headers, other_body = asyncio.run(
            run_request(f"{prefix}2/gradio_api/file=scene.glb")
        )
        assert b"content-encoding" not in other_headers
        assert other_body == payload
