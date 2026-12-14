"""Optional Chromium verification. Run against a local node server.mjs on port 3000."""
import json
import os
from playwright.sync_api import sync_playwright


def check_migration(page):
    page.goto("/")
    project = page.evaluate("""async () => {
      const {newProject} = await import('/story.js')
      const data = newProject()
      data.approved = 15
      for (const [i,ep] of data.episodes.entries()) {
        ep.directions = {0:'ต้นฉบับ ตอน '+i, 1:'รายละเอียด '+i}
      }
      const {episodes,reference,...fields} = data
      const open = indexedDB.open('aigen.series',1)
      open.onupgradeneeded = () => open.result.createObjectStore('records')
      await new Promise(resolve => open.onsuccess=resolve)
      const tx = open.result.transaction('records','readwrite')
      const store = tx.objectStore('records')
      store.put({...fields,versionId:'original',count:episodes.length},'header')
      store.put(reference,'picture')
      episodes.forEach((ep,i) => store.put(ep,i))
      await new Promise(resolve => tx.oncomplete=resolve)
      open.result.close()
      return data
    }""")

    def backup():
        with page.expect_download() as download:
            page.click("#backup")
        return json.loads(download.value.path().read_text(encoding="utf-8"))

    page.goto("/series.html")
    page.wait_for_selector("#episodes button")
    assert backup() == project
    assert page.input_value("#direction") == project["episodes"][15]["directions"]["0"]
    page.fill("#direction", "เปลี่ยนเฉพาะตอนเดียว")
    page.fill("#minutes", "7")
    page.click("#applyAll")
    page.wait_for_function("document.querySelector('#stored').textContent.includes('แล้ว')")
    project["episodes"][15]["directions"]["0"] = "เปลี่ยนเฉพาะตอนเดียว"
    for episode in project["episodes"][15:]:
        episode["seconds"] = 420
    assert backup() == project
    page.reload()
    page.wait_for_selector("#episodes button")
    assert backup() == project
    print("Passed browser storage migration and full backup of 120 episodes")


def benchmark(page, count, seconds):
    page.goto("/series.html")
    page.wait_for_selector("#episodes button")
    session = page.context.new_cdp_session(page)
    shots = page.evaluate("""async ([n,t]) => {
      const {newProject,validateProject} = await import('/story.js')
      const {episodePlan} = await import('/plan.js')
      const project = newProject()
      const count = episodePlan(t).shots.length
      const line = 'ตัวละครวางแผ่นหยกบนโต๊ะไม้แล้วหันหน้าไปทางหน้าต่างเมื่อได้ยินเสียงระฆัง '.repeat(3)
      project.episodes = Array.from({length:n},(_,k) => {
        const ep = {...project.episodes[k%120],use:'',receive:'',directions:{},seconds:t}
        for(let s=0;s<count;s++) ep.directions[s]=(k+' '+s+' '+line).slice(0,150)
        return ep
      })
      project.approved = n-1
      const file = new File([JSON.stringify(validateProject(project))],'trial.json')
      const dt = new DataTransfer()
      dt.items.add(file)
      const field = document.getElementById('json')
      field.files = dt.files
      await field.onchange()
      return n*count
    }""", [count, seconds])
    page.wait_for_function("document.querySelector('#stored').textContent.includes('แล้ว')")
    page.reload()
    page.wait_for_function("n => document.querySelector('#number').textContent.includes('ตอนที่ '+n)", arg=count)
    page.wait_for_timeout(250)
    session.send("HeapProfiler.collectGarbage")
    heap = session.send("Runtime.getHeapUsage")["usedSize"] / 1024**2
    # Synchronous input handlers only. IndexedDB, layout and paint can finish later.
    median, p95 = page.evaluate("""async () => {
      const times = []
      const field = document.getElementById('fact')
      for(let i=0;i<110;i++){
        field.value='ทดสอบความต่อเนื่อง '+i
        const start=performance.now()
        field.dispatchEvent(new Event('input'))
        if(i>=10) times.push(performance.now()-start)
        await new Promise(resolve=>setTimeout(resolve,16))
      }
      times.sort((a,b)=>a-b)
      return [times[49],times[94]]
    }""")
    page.wait_for_function("document.querySelector('#stored').textContent.includes('แล้ว')")
    page.reload()
    page.wait_for_function("document.querySelector('#fact').value.endsWith('109')")
    assert len(page.input_value("#direction")) == 150
    print(json.dumps(dict(episodes=count, seconds=seconds, shots=shots, heapMiB=round(heap, 2),
                          medianMs=round(median, 3), p95Ms=round(p95, 3))))


if __name__ == "__main__":
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=os.getenv("CHROMIUM_BIN"))
        print("Chromium", browser.version)
        for case in [None, (120, 600), (500, 1200)]:
            # Use a separate non-persistent profile for every test.
            tab = browser.new_page(base_url="http://127.0.0.1:3000")
            tab.set_default_timeout(60000)
            tab.on("dialog", lambda dialog: dialog.accept())
            errors = []
            tab.on("pageerror", lambda error: errors.append(str(error)))
            if case:
                benchmark(tab, *case)
            else:
                check_migration(tab)
            assert not errors, errors
            tab.close()
        browser.close()
