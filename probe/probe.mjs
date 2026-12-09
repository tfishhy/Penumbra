// Throwaway CI experiment: which Chromium flags present WebGPU frames on this machine?
import { chromium } from "@playwright/test";
const page_ = `<body style="margin:0;background:#fff"><canvas id=c width=100 height=100></canvas><script type=module>
const log=[];window.__log=log;
try{const a=await navigator.gpu.requestAdapter(); if(!a){log.push('no adapter')} else {
log.push('adapter '+[a.info.vendor,a.info.architecture,a.info.device,a.info.description].join('|'));
const d=await a.requestDevice(); d.lost.then(i=>log.push('LOST '+i.reason+' '+i.message));
d.addEventListener('uncapturederror',e=>log.push('ERR '+e.error.message));
const ctx=document.getElementById('c').getContext('webgpu');
ctx.configure({device:d,format:navigator.gpu.getPreferredCanvasFormat(),alphaMode:'premultiplied'});
const f=()=>{const e=d.createCommandEncoder();const p=e.beginRenderPass({colorAttachments:[{view:ctx.getCurrentTexture().createView(),clearValue:{r:1,g:0,b:0,a:1},loadOp:'clear',storeOp:'store'}]});p.end();d.queue.submit([e.finish()]);};
f();if(location.search!=="?once")setTimeout(f,300);log.push('drew')}}catch(e){log.push('EXC '+e)}
</script>`;
const base = ["--enable-unsafe-webgpu", "--enable-features=Vulkan"];
const sets = {
  once: [...base, "--use-angle=vulkan", "--use-vulkan=swiftshader", "--use-webgpu-adapter=swiftshader"],
  twice: [...base, "--use-angle=vulkan", "--use-vulkan=swiftshader", "--use-webgpu-adapter=swiftshader"],
};
const headless = true;
for (const channel of [undefined, "chromium"]) for (const [name, args] of Object.entries(sets)) {
  let line = `${channel ?? "headless-shell"} ${name}: `;
  try {
    const b = await chromium.launch({ args, headless, ...(channel && { channel }) });
    const p = await b.newPage();
    const errs = []; p.on("console", (m) => errs.push(m.text().slice(0, 160)));
    await p.route(/localhost:9/, (r) => r.fulfill({ contentType: "text/html", body: page_ }));
    await p.goto(name==="once"?"http://localhost:9/?once":"http://localhost:9/"); await p.waitForTimeout(1500);
    const shot = (await p.screenshot({ clip: { x: 50, y: 50, width: 1, height: 1 } })).toString("base64");
    const px = await p.evaluate(async (s) => { const bm = await createImageBitmap(await (await fetch("data:image/png;base64," + s)).blob()); const c = new OffscreenCanvas(1, 1).getContext("2d"); c.drawImage(bm, 0, 0); return Array.from(c.getImageData(0, 0, 1, 1).data.slice(0, 3)); }, shot);
    line += `${px.join(",") === "255,0,0" ? "RED ✅" : "no frame ❌ " + px} | ${(await p.evaluate(() => window.__log)).join(" ; ")} | console: ${errs.join(" / ")}`;
    await b.close();
  } catch (e) { line += "launch failed " + String(e).slice(0, 150); }
  console.log(line);
}
