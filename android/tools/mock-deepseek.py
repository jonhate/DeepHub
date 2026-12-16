#!/usr/bin/env python3
"""Mock api.deepseek.com for offline verification of the chat-demo frontend.

What the real v0.1.3 bundle actually calls (verified by reading main.4fc5bb07.js):
  * GET  {base}/models                        -> key validation / model list
  * POST {base}/anthropic/v1/messages         -> chat, ALWAYS stream:true,
                                                 header x-api-key (+ anthropic-beta
                                                 when files are attached)
  * POST {base}/anthropic/v1/files            -> file upload (not mocked here)
The bundle contains no `chat/completions` reference at all, so the OpenAI-style
endpoint is served too, purely because the harness spec asked for it.

Endpoints
  POST /anthropic/v1/messages  (+ /v1/messages, /messages)
  POST /chat/completions       (+ /v1/chat/completions)   [OpenAI-compatible]
  GET  /models                 (+ /v1/models)
  OPTIONS *                    CORS preflight (mirrors requested headers)

Streaming dialects
  /messages           -> Anthropic SSE: message_start, content_block_start,
                         content_block_delta(text_delta|thinking_delta),
                         content_block_stop, message_delta, message_stop
  /chat/completions   -> OpenAI SSE: data: {...delta...} ... data: [DONE]

Reasoning: emitted when the model name contains "reasoner", or when the request
carries a thinking-style hint, as an Anthropic `thinking` block (what this
frontend renders); on the OpenAI path as delta.reasoning_content.

Every request and every finished stream is appended to tools/mock-deepseek.log
as one JSON line.

Usage:  python mock-deepseek.py [port]     (default port 18081)
"""

import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 18081
HERE = os.path.dirname(os.path.abspath(__file__))
LOG_PATH = os.path.join(HERE, "mock-deepseek.log")

_log_lock = threading.Lock()
_req_counter = [0]

PLAIN = ["你好", "！", "我是", "本地", "mock", "服务", "。", "有什么", "可以", "帮你", "的", "吗", "？"]
THINK = ["用户", "在", "打招呼", "，", "应当", "友好", "回应", "。"]


def log(event):
    event = dict(event)
    event["ts"] = time.strftime("%Y-%m-%dT%H:%M:%S", time.localtime())
    line = json.dumps(event, ensure_ascii=False)
    with _log_lock:
        try:
            with open(LOG_PATH, "a", encoding="utf-8") as fh:
                fh.write(line + "\n")
                fh.flush()
        except Exception:
            pass
    print("[mock] " + line, flush=True)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    server_version = "MockDeepSeek/2.0"

    def log_message(self, fmt, *args):
        pass

    # ---------- plumbing ----------
    def _cors(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        asked = self.headers.get("Access-Control-Request-Headers")
        self.send_header(
            "Access-Control-Allow-Headers",
            asked or "Content-Type, Authorization, x-api-key, anthropic-version, "
                     "anthropic-beta, anthropic-dangerous-direct-browser-access, "
                     "Accept, X-Requested-With, Cache-Control, Pragma",
        )
        self.send_header("Access-Control-Max-Age", "86400")

    def _read_body(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) if length else b""
        try:
            return json.loads(raw.decode("utf-8")) if raw else {}
        except Exception:
            return {"__raw__": raw.decode("utf-8", "replace")}

    def _send_json(self, obj, status=200):
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self._cors()
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)
        self.wfile.flush()

    def _sse_open(self):
        # No Content-Length and no chunking, so the stream ends by closing the
        # connection; send Connection: close so clients (curl included) finish
        # reading instead of waiting for more bytes forever.
        self.close_connection = True
        self.send_response(200)
        self._cors()
        self.send_header("Content-Type", "text/event-stream; charset=utf-8")
        self.send_header("Cache-Control", "no-cache, no-transform")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Connection", "close")
        self.end_headers()

    def _sse(self, event, data):
        self.wfile.write(("event: %s\ndata: %s\n\n" % (event, data)).encode("utf-8"))
        self.wfile.flush()

    # ---------- verbs ----------
    def do_OPTIONS(self):
        log({"kind": "preflight", "path": self.path,
             "acrh": self.headers.get("Access-Control-Request-Headers"),
             "acrm": self.headers.get("Access-Control-Request-Method"),
             "origin": self.headers.get("Origin")})
        self.send_response(200)
        self._cors()
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?")[0].rstrip("/")
        log({"kind": "get", "path": self.path,
             "auth": bool(self.headers.get("Authorization") or self.headers.get("x-api-key"))})
        if path in ("/models", "/v1/models"):
            self._send_json({"object": "list", "data": [
                {"id": "deepseek-chat", "object": "model", "owned_by": "deepseek"},
                {"id": "deepseek-reasoner", "object": "model", "owned_by": "deepseek"},
            ]})
            return
        if path in ("", "/health", "/v1/health"):
            self._send_json({"ok": True, "service": "mock-deepseek", "port": PORT})
            return
        self._send_json({"error": {"message": "not found: " + self.path,
                                   "type": "invalid_request_error", "param": None,
                                   "code": "not_found"}}, status=404)

    def do_POST(self):
        path = self.path.split("?")[0].rstrip("/")
        body = self._read_body()
        _req_counter[0] += 1
        n = _req_counter[0]
        model = str(body.get("model") or "")
        stream = bool(body.get("stream"))
        msgs = body.get("messages") or []
        last_user = ""
        for m in reversed(msgs):
            if isinstance(m, dict) and m.get("role") == "user":
                c = m.get("content")
                if isinstance(c, str):
                    last_user = c
                elif isinstance(c, list):
                    last_user = " ".join(str(p.get("text", "")) for p in c if isinstance(p, dict))
                break
        thinking = bool(
            "reasoner" in model.lower()
            or body.get("thinking")
            or any(isinstance(b, dict) and b.get("type") == "thinking"
                   for b in (body.get("betas") or []))
        )
        log({"kind": "chat", "n": n, "path": self.path, "model": model, "stream": stream,
             "messages": len(msgs), "last_user": last_user[:200],
             "x_api_key": (self.headers.get("x-api-key") or "")[:16],
             "anthropic_beta": self.headers.get("anthropic-beta"),
             "accept": self.headers.get("Accept"),
             "origin": self.headers.get("Origin"),
             "system_prefix": str(body.get("system") or "")[:120],
             "keys": sorted(body.keys())})

        if path in ("/anthropic/v1/messages", "/v1/messages", "/messages"):
            if stream:
                self._anthropic_stream(n, model, thinking)
            else:
                self._anthropic_complete(n, model, thinking)
            return
        if path in ("/chat/completions", "/v1/chat/completions"):
            if stream:
                self._openai_stream(n, model, thinking)
            else:
                self._openai_complete(n, model, thinking)
            return
        self._send_json({"error": {"message": "not found: " + self.path,
                                   "type": "invalid_request_error", "param": None,
                                   "code": "not_found"}}, status=404)

    # ---------- Anthropic dialect ----------
    def _anthropic_stream(self, n, model, thinking):
        self._sse_open()
        sent = 0
        try:
            self._sse("message_start", json.dumps({
                "type": "message_start",
                "message": {"id": "msg_mock_1", "type": "message", "role": "assistant",
                            "model": model, "content": [],
                            "usage": {"input_tokens": 12, "output_tokens": 0}},
            }, ensure_ascii=False))
            idx = 0
            if thinking:
                self._sse("content_block_start", json.dumps({
                    "type": "content_block_start", "index": idx,
                    "content_block": {"type": "thinking", "thinking": "", "signature": ""},
                }, ensure_ascii=False))
                for piece in THINK:
                    self._sse("content_block_delta", json.dumps({
                        "type": "content_block_delta", "index": idx,
                        "delta": {"type": "thinking_delta", "thinking": piece},
                    }, ensure_ascii=False))
                    sent += 1
                    time.sleep(0.04)
                self._sse("content_block_delta", json.dumps({
                    "type": "content_block_delta", "index": idx,
                    "delta": {"type": "signature_delta", "signature": "mock-signature"},
                }, ensure_ascii=False))
                self._sse("content_block_stop", json.dumps({
                    "type": "content_block_stop", "index": idx}, ensure_ascii=False))
                idx += 1
            self._sse("content_block_start", json.dumps({
                "type": "content_block_start", "index": idx,
                "content_block": {"type": "text", "text": ""},
            }, ensure_ascii=False))
            for piece in PLAIN:
                self._sse("content_block_delta", json.dumps({
                    "type": "content_block_delta", "index": idx,
                    "delta": {"type": "text_delta", "text": piece},
                }, ensure_ascii=False))
                sent += 1
                time.sleep(0.04)
            self._sse("content_block_stop", json.dumps({
                "type": "content_block_stop", "index": idx}, ensure_ascii=False))
            self._sse("message_delta", json.dumps({
                "type": "message_delta",
                "delta": {"stop_reason": "end_turn", "stop_sequence": None},
                "usage": {"output_tokens": sent},
            }, ensure_ascii=False))
            self._sse("message_stop", json.dumps({"type": "message_stop"}, ensure_ascii=False))
            log({"kind": "anthropic_stream_done", "n": n, "model": model,
                 "thinking": thinking, "deltas": sent})
        except (BrokenPipeError, ConnectionResetError):
            log({"kind": "stream_aborted", "n": n, "deltas": sent})

    def _anthropic_complete(self, n, model, thinking):
        content = []
        if thinking:
            content.append({"type": "thinking", "thinking": "".join(THINK),
                            "signature": "mock-signature"})
        content.append({"type": "text", "text": "".join(PLAIN)})
        log({"kind": "anthropic_complete_sent", "n": n, "model": model})
        self._send_json({
            "id": "msg_mock_1", "type": "message", "role": "assistant", "model": model,
            "content": content, "stop_reason": "end_turn", "stop_sequence": None,
            "usage": {"input_tokens": 12, "output_tokens": len("".join(PLAIN))},
        })

    # ---------- OpenAI dialect (not used by this bundle) ----------
    def _oa_chunk(self, model, delta, finish=None, usage=None):
        obj = {"id": "mock-cmpl-1", "object": "chat.completion.chunk",
               "created": int(time.time()), "model": model,
               "choices": [{"index": 0, "delta": delta, "finish_reason": finish,
                            "logprobs": None}]}
        if usage is not None:
            obj["usage"] = usage
        return "data: " + json.dumps(obj, ensure_ascii=False) + "\n\n"

    def _openai_stream(self, n, model, thinking):
        self._sse_open()
        sent = 0
        try:
            self.wfile.write(b": mock-deepseek stream start\n\n")
            self.wfile.write(self._oa_chunk(model, {"role": "assistant", "content": ""}).encode())
            self.wfile.flush()
            if thinking:
                for piece in THINK:
                    self.wfile.write(self._oa_chunk(model, {"reasoning_content": piece}).encode())
                    self.wfile.flush()
                    sent += 1
                    time.sleep(0.04)
            for piece in PLAIN:
                self.wfile.write(self._oa_chunk(model, {"content": piece}).encode())
                self.wfile.flush()
                sent += 1
                time.sleep(0.04)
            self.wfile.write(self._oa_chunk(
                model, {}, finish="stop", usage={"total_tokens": 12 + sent}).encode())
            self.wfile.write(b"data: [DONE]\n\n")
            self.wfile.flush()
            log({"kind": "openai_stream_done", "n": n, "model": model, "deltas": sent})
        except (BrokenPipeError, ConnectionResetError):
            log({"kind": "stream_aborted", "n": n, "deltas": sent})

    def _openai_complete(self, n, model, thinking):
        text = "".join(PLAIN)
        message = {"role": "assistant", "content": text}
        if thinking:
            message["reasoning_content"] = "".join(THINK)
        self._send_json({
            "id": "mock-cmpl-1", "object": "chat.completion", "created": int(time.time()),
            "model": model,
            "choices": [{"index": 0, "message": message, "finish_reason": "stop",
                         "logprobs": None}],
            "usage": {"prompt_tokens": 12, "completion_tokens": len(text),
                      "total_tokens": 12 + len(text)},
        })


def main():
    srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    srv.daemon_threads = True
    log({"kind": "start", "port": PORT, "log": LOG_PATH, "dialects": ["anthropic", "openai"]})
    print("mock-deepseek listening on http://127.0.0.1:%d  (log: %s)" % (PORT, LOG_PATH),
          flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
