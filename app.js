import { CreateWebWorkerMLCEngine, hasModelInCache } from "./webllm.js";
const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch {} },
};
let history = [];
try { history = JSON.parse(store.get("chat")) || []; } catch {}
let engine, worker, busy = false;

function bubble(role, text) {
  const d = document.createElement("div");
  d.className = "msg " + role;
  d.textContent = text;
  $("chat").append(d);
  $("chat").scrollTop = $("chat").scrollHeight;
  return d;
}
history.forEach((m) => bubble(m.role, m.content));

function ready(on) {
  $("input").disabled = !on;
  $("send").disabled = !on;
}

async function load() {
  const id = $("model").value;
  if (!navigator.gpu || !(await navigator.gpu.requestAdapter())) {
    $("status").textContent = "Perangkat/browser ini belum mendukung WebGPU. Coba Chrome atau Edge terbaru, atau perangkat yang lebih baru.";
    return;
  }
  ready(false);
  $("load").disabled = $("model").disabled = true;
  $("bar").hidden = false;
  try {
    navigator.storage?.persist?.();
    if (!navigator.onLine && !(await hasModelInCache(id)))
      throw new Error("Model ini belum diunduh. Sambungkan internet sekali dulu.");
    await engine?.unload();
    worker?.terminate();
    worker = new Worker("worker.js", { type: "module" });
    engine = await CreateWebWorkerMLCEngine(worker, id, {
      initProgressCallback: (p) => { $("bar").value = p.progress; $("status").textContent = p.text; },
    });
    store.set("model", id);
    $("status").textContent = "Siap. Model tersimpan di perangkat dan bisa dipakai offline.";
    ready(true);
    $("input").focus();
  } catch (err) {
    engine = undefined;
    $("status").textContent = "Gagal memuat model: " + (err?.message || err);
  }
  $("bar").hidden = true;
  $("load").disabled = $("model").disabled = false;
}

$("load").onclick = load;

$("form").onsubmit = async (e) => {
  e.preventDefault();
  if (busy) { engine.interruptGenerate(); return; }
  const text = $("input").value.trim();
  if (!text || !engine) return;
  $("input").value = "";
  history.push({ role: "user", content: text });
  bubble("user", text);
  const out = bubble("assistant", "…");
  busy = true;
  $("send").textContent = "Stop";
  $("load").disabled = $("model").disabled = $("clear").disabled = true;
  let answer = "";
  try {
    let recent = history.slice(-7);
    if (recent[0].role !== "user") recent = recent.slice(1);
    const stream = await engine.chat.completions.create({
      messages: [{ role: "system", content: "Kamu asisten yang ramah. Jawab dalam bahasa Indonesia dengan jelas dan singkat. Jika tidak tahu, katakan tidak tahu." }, ...recent],
      stream: true, temperature: 0.6, max_tokens: 700,
    });
    for await (const part of stream) {
      answer += part.choices[0]?.delta?.content || "";
      out.textContent = answer || "…";
      $("chat").scrollTop = $("chat").scrollHeight;
    }
    history.push({ role: "assistant", content: answer });
    store.set("chat", JSON.stringify(history.slice(-40)));
  } catch (err) {
    history.pop();
    out.textContent = "Terjadi kesalahan: " + (err?.message || err) + ". Coba model yang lebih ringan.";
  }
  busy = false;
  $("send").textContent = "Kirim";
  $("load").disabled = $("model").disabled = $("clear").disabled = false;
};

$("input").onkeydown = (e) => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (!busy) $("form").requestSubmit(); }
};
$("clear").onclick = () => { history = []; store.set("chat", "[]"); $("chat").replaceChildren(); };

if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");

const saved = store.get("model");
if (saved) {
  $("model").value = saved;
  hasModelInCache(saved).then((yes) => { if (yes) load(); });
}
