import {build} from 'esbuild'
import {mkdir,readFile,copyFile,writeFile,rm} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const read=path=>readFile(path,'utf8')
const rows=JSON.parse(await read('assets/articles.json'))
const questions=JSON.parse(await read('src/questions.json'))
const refs=new Set(questions.map(q=>q.ref))
if(questions.length!==160||refs.size!==80||Object.keys(rows).length!==1604)
 throw new Error('Unexpected catalogue size')
for (const [id,a] of Object.entries(rows)){
 if(!a.body || refs.has(id)!==Boolean(a.plain) || Object.keys(a).some(k=>!['l','n','h','body','plain'].includes(k)))throw new Error('Invalid public record: '+id)
}
for(const id of refs)if(!rows[id]?.plain)throw new Error('Missing reference: '+id)
await rm('dist',{recursive:true,force:true})
await mkdir('dist/assets',{recursive:true})
for(const path of ['assets/articles.json','assets/ferry.webp','assets/scenes.webp','assets/favicon.svg'])await copyFile(path,'dist/'+path)
const compiled=await build({entryPoints:['src/main.tsx'],bundle:true,minify:true,format:'esm',target:'es2020',jsx:'automatic',legalComments:'inline',write:false,define:{'process.env.NODE_ENV':'"production"'}})
const stamp=buf=>createHash('sha256').update(buf).digest('hex').slice(0,10)
const js=compiled.outputFiles[0].contents,css=(await read('src/globals.css')).replaceAll('../assets/','./assets/')
const script='app-'+stamp(js)+'.js',style='style-'+stamp(css)+'.css'
await writeFile('dist/'+script,js)
await writeFile('dist/'+style,css)
await writeFile('dist/index.html',(await read('index.html')).replace('./src/main.tsx','./'+script).replace('./src/globals.css','./'+style))
await writeFile('dist/licenses.txt',(await Promise.all(['react','react-dom','scheduler','lucide-react'].map(async name=>name+'\n'+await read('node_modules/'+name+'/LICENSE')))).join('\n'))
console.log('Built joubiyori: 160 exercises, 80 explanations, 1604 law texts')
