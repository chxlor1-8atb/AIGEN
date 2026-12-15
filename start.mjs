import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'

const [major,minor]=process.versions.node.split('.').map(Number)
if(major<22||(major===22&&minor<7))throw Error('AIGEN requires Node.js 22.7 or later')
process.chdir(fileURLToPath(new URL('.',import.meta.url)))
const {server}=await import('./server.mjs')
const url='http://127.0.0.1:3000/'
function openStudio(){
  console.log('AIGEN Series Studio  '+url+'  (Ctrl+C to stop)')
  if(process.env.AIGEN_NO_BROWSER==='1')return
  const [cmd,...args]=process.platform==='win32'?['rundll32.exe','url.dll,FileProtocolHandler',url]:
    [process.platform==='darwin'?'open':'xdg-open',url]
  const browser=spawn(cmd,args,{detached:true,stdio:'ignore',windowsHide:true})
  browser.on('error',()=>console.log('Open '+url+' in your browser.'))
  browser.unref()
}
if(server.listening)openStudio()
else server.once('listening',openStudio)
