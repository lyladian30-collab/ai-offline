import { WebWorkerMLCEngineHandler } from "./webllm.js";
const handler = new WebWorkerMLCEngineHandler();
self.onmessage = (e) => handler.onmessage(e);
