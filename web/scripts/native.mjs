import { build } from 'esbuild'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
const root = new URL('../', import.meta.url)
const localCore = fileURLToPath(new URL('../src/core', root))
const monorepoCore = fileURLToPath(
  new URL('../../houduan/dsh-yinkai-decision/src/core', root),
)
const core = existsSync(localCore) ? localCore : monorepoCore
const { outputFiles } = await build({
  entryPoints: ['src/native.tsx'],
  bundle: true,
  write: false,
  format: 'iife',
  globalName: 'YinkaiUI',
  minify: true,
  alias: { '@yinkai/core': core },
  define: { 'process.env.NODE_ENV': '"production"', __YK_NATIVE__: 'true' },
  target: 'es2022',
})
const css = readdirSync('dist/assets')
  .filter((n) => n.endsWith('.css'))
  .map((n) => readFileSync('dist/assets/' + n, 'utf8'))
  .join('\n')
  .replaceAll(':root', ':host')
writeFileSync(
  'dist/client.js',
  `window.__ModuleLoader__.load({
id:"dsh-yinkai-decision",factory:(require)=>{
const Host=require("react");
${outputFiles[0].text}
const css=${JSON.stringify(css)};
function component(which){return function View(){
const ref=Host.useRef(null);
Host.useEffect(()=>YinkaiUI.mount(ref.current,which,css),[]);
return Host.createElement('div',{ref,style:{width:'100%',height:'100%',minHeight:0,overflow:'auto'}})
}}
function Glyph({size=20}){return Host.createElement('svg',{viewBox:'0 0 24 24',width:size,height:size,stroke:'currentColor',strokeWidth:1.7,fill:'none',strokeLinecap:'round',strokeLinejoin:'round'},Host.createElement('path',{d:'M20 12a8 8 0 1 0-5 7.42L20 21l-1.3-4.6A8 8 0 0 0 20 12ZM8.5 12l2.5 2.5L16 9'}))}
return {inject:['slots'],apply(ctx){
function slot(meta,view){ctx.effect(()=>ctx.slots.inject(meta.name,()=>ctx.slots.register(meta,view)),'yinkai '+meta.name)}
slot({name:'main',key:'yinkai-decision'},component('main'))
slot({name:'settings.section',id:'yinkai-decision-settings',order:101,label:()=> 'Yinkai决策设置'},component('settings'))
slot({name:'sidebar.panellist',id:'yinkai-decision',order:101,label:()=> 'Yinkai决策'},Glyph)
}}
}});`,
)
