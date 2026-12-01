# The village's own speech server

**What it is.** A speech-to-text server that the village runs as its own service, beside the village's server. It is
free, and it is faster than the village server's built-in Whisper. The lead chose it on 30 Nov 2026: "a. sounds great!
Let's do this!".

**What it uses.** It is [speaches](https://speaches.ai/), which runs faster-whisper behind the same API as OpenAI's
audio transcription. The village asks it exactly as it asks OpenAI (`server/lib/voiceTranscription.ts`, provider
`selfhosted`). Under **Automatic** it is asked first. When it has no address, or does not answer, the next service in
the order writes recordings down, ending with the village server's own Whisper.

This page gives the steps. It holds no host address: each village keeps its own address in Admin, Integrations.

## 1. The service

| | |
|---|---|
| Image | `ghcr.io/speaches-ai/speaches:0.8.3-cpu` |
| Pinned by digest | `ghcr.io/speaches-ai/speaches@sha256:21e3df06d842fb7802ab470dd77c25f0e8c0d22950e8d8c6ae886e851af53ef8` (the multi-platform index for `0.8.3-cpu`, built 19 Sep 2025; amd64 and arm64) |
| Port | 8000 (`UVICORN_PORT`) |
| Volume | `/home/ubuntu/.cache/huggingface`: the downloaded models. Without it, every restart downloads them again. | <!-- public-tree-ok: the speech server image's own model cache inside its container (its HOME), not anybody's machine -->
| CPU | 4 cores. The server uses as many as `WHISPER__CPU_THREADS` says. |
| Memory | 2 GB for `Systran/faster-whisper-small`, 1 GB for `Systran/faster-whisper-base`. These are estimates, not measurements: watch the first days and lower or raise. |
| Public address | **https, on a public name** (the host's own domain for the service). |

Why the address must be public: the village calls every address an admin types through the same guard
(`server/lib/toolcheck.ts`). The guard dials https only and refuses private addresses, which stops a typed address
from reaching an internal service. A private-network address, such as the host's internal name for the service, is
refused by that guard. Allowing one would mean loosening the guard, and that is a decision for the lead, not a setting.

## 2. Its environment

| Variable | Value | Why |
|---|---|---|
| `API_KEY` | a long random value (for example `openssl rand -hex 32`) | **Required on a public address.** With it set, every request must carry the key, so only the village can use the server. The same value goes under Admin, Integrations, **Voice transcription, the village's speech server**. |
| `WHISPER__COMPUTE_TYPE` | `int8` | The quantised model: much less memory and faster on CPU, with nearly the same words. |
| `WHISPER__CPU_THREADS` | `4` | The cores one recording may use. Match the service's CPU. |
| `WHISPER__TTL` | `-1` | Keeps the model loaded. Otherwise it unloads after 5 idle minutes, and the next recording waits for it to load again. |
| `ENABLE_UI` | `false` | No web page of its own: only the API. |
| `LOG_LEVEL` | `info` | The default, `debug`, writes far more. |
| `RAILWAY_RUN_UID` | `0`, on Railway only | Railway mounts the volume owned by root, while this image runs as an ordinary user. Without it the model download fails with "Permission denied" (Errno 13), and every request answers 500. Found setting up the first village's server on 30 Nov 2026. On another host, give the volume to the image's user instead. |

Two more are left at their defaults:

- `WHISPER__INFERENCE_DEVICE` defaults to `auto`, which finds the CPU.
- The voice filter (`_unstable_vad_filter`) is on by default. It drops silences, which keeps Whisper from writing words
  nobody said.

The village sends no language, so Whisper detects it: English and Spanish are both written in their own language.

## 3. The model, once

speaches 0.8.3 does not download a model by itself. After the service first starts, ask it once for the model the
village will use:

```
curl -X POST -H "Authorization: Bearer <API_KEY>" https://<the speech server's address>/v1/models/Systran/faster-whisper-small
```

It answers 200 "downloaded", or 201 "already exists". The model lands on the volume, so a restart keeps it. For the
smaller, faster `base` model, download `Systran/faster-whisper-base` as well and type that name in the card (step 5).

## 4. Its health check

With `API_KEY` set, **every** route asks for the key, `/health` included. So:

- **A health check that runs inside the container** (Docker Compose's `healthcheck`, or any runner that executes a
  command) can send the key:

  ```
  python3 -c "import os,urllib.request;urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:8000/health',headers={'Authorization':'Bearer '+os.environ['API_KEY']}),timeout=5)"
  ```

  Every 30 seconds, a 5 second timeout, 3 retries, and a 60 second start period while the model loads.
- **A host whose health check is an HTTP path with no headers** cannot pass the key, so `/health` answers 403 there.
  Leave that host's HTTP health check off for this service. The live check is then the village's own: the
  Integrations card looks at the server each time it opens, and says whether it answers.

## 5. Tell the village

In Admin, Integrations, **Voice transcription: which service**:

1. Under **The village's speech server**, type the address (https, no `/v1` and no key in it) and the model
   (`Systran/faster-whisper-small` unless you chose another). Press **Save the speech server**.
2. In the card **Voice transcription, the village's speech server**, paste the same `API_KEY`.
3. Choose **The village's speech server** (it alone, with the village server's Whisper behind it) or **Automatic** (it
   first, then any keyed service, then the village server's Whisper).

The card then says either "The speech server answers.", or why it does not answer and who writes recordings down
meanwhile.

## 6. Measuring it against the others

`scripts/voice-providers-compare.ts` runs the same five recordings through every service a **test** village is ready to
use, and prints stop-to-words for each, whole and in 30 second pieces. Its header gives the steps. With `--jfk <file>`,
it also checks one recording word for word against the JFK inaugural line.
