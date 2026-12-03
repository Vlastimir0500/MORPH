import { useEffect, useRef, useState } from "react";
import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, FileText, Link as LinkIcon, Printer, Search, X } from "lucide-react";
import { chapters, type Slug } from "./chapters";
import { entries } from "./entries";
import { Contract, Downloads, IsaTable, Results, Sources, Timing, Verification, tree } from "./Panels";
import data from "./evidence.generated.json";
import { searchChapters, sectionId } from "./search";
import "./reference.css";

function Article({slug, paper=false}:{slug:Slug;paper?:boolean}) {
  const i=chapters.findIndex(ch=>ch.slug===slug);
  const chapter=chapters[i], entry=entries[slug];
  const prefix=paper?"paper-":"ref-";
  return <article className="ref-article" aria-labelledby={prefix+slug}>
    <header className="ref-article-head"><div className="ref-folio"><span/>Chapter {String(i+1).padStart(2,"0")} / 11</div>
      <h1 id={prefix+slug}>{chapter.title}</h1><p className="ref-deck">{entry.abstract}</p><Sources ids={entry.sources}/></header>
    {entry.sections.map(s=><section className="ref-section" key={s.title} id={prefix+slug+"-"+sectionId(s.title)}>
      <h2>{s.title} <a className="ref-permalink" href={"#/docs/"+slug+"/"+sectionId(s.title)} aria-label={"Link to "+s.title}><LinkIcon size={16}/></a></h2>
      <p>{s.text}</p>{s.code&&<pre tabIndex={0} aria-label={s.title+" example"}><code>{s.code}</code></pre>}<Sources ids={s.sources}/>
    </section>)}
    {slug==="isa"&&<IsaTable/>}{slug==="verification"&&<Verification/>}{slug==="results"&&<Results/>}
    {slug==="mathematics"&&<Timing/>}{slug==="reproducibility"&&<Downloads/>}{slug==="insight"&&<Contract/>}
    <div className="ref-bottom"><a href={tree+"/commit/"+data.sha}>{data.tag} · {data.sha.slice(0,10)}</a><span>Engineering reference</span></div>
  </article>;
}
export default function Reference({slug}:{slug?:string}) {
  const key = (slug || "problem").split("/")[0];
  const chapter=chapters.find(c=>c.slug===key);
  const [query,setQuery]=useState(""), [navOpen, toggleNav]=useState(false);
  const result=searchChapters(query);
  const input=useRef<HTMLInputElement>(null);
  const [hash,setHash]=useState(window.location.hash);
  useEffect(()=>{
    const onHash=()=>setHash(window.location.hash);
    window.addEventListener("hashchange",onHash);
    return ()=>window.removeEventListener("hashchange",onHash);
  },[]);
  useEffect(()=>{
    const id=hash.split("/")[3];
    if (id && chapter) document.getElementById("ref-"+chapter.slug+"-"+id)?.scrollIntoView({block:"start"});
  },[chapter,hash]);
  useEffect(()=>{toggleNav(false);},[chapter]);
  const idx=chapters.findIndex(c=>c.slug===key);
  return <div className="ref-root">
    <div className="ref-on-screen">
      <div className="ref-mast"><div><BookOpen size={17}/> Technical documentation</div><button onClick={()=>window.print()}><Printer size={16}/> Print reference</button></div>
      <div className="ref-layout"><aside className="ref-rail" aria-label="Reference navigation">
        <button className="ref-mobile-menu" onClick={()=>toggleNav(!navOpen)} aria-expanded={navOpen} aria-controls="ref-navigation"><BookOpen size={16}/> Contents and search <ChevronDown size={16}/></button>
        <div className={"ref-navigation"+(navOpen?" ref-nav-open":"")} id="ref-navigation">
          <label className="ref-search"><Search size={16}/><input ref={input} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search reference" aria-label="Search reference text"/>{query&&<button onClick={()=>{setQuery("");input.current?.focus();}} aria-label="Clear reference search"><X size={15}/></button>}</label>
          <div className="ref-rail-title">{query?"Search results":"Contents"}</div>
          {query&&<p className="ref-result-count" role="status">{result.length} matching chapter{result.length===1?"":"s"}</p>}
          <nav aria-label="Chapters">{result.map(c=><a key={c.slug} href={"#/docs/"+c.slug} onClick={()=>{toggleNav(false);if(c.slug===key)window.scrollTo(0,0);}} aria-current={c.slug===key?"page":undefined}><span>{String(chapters.indexOf(c)+1).padStart(2,"0")}</span>{c.title}</a>)}</nav>
          <div className="ref-version"><FileText size={16}/><span>Release M6 · v0.7<br/><a href={tree+"/commit/"+data.sha}>{data.sha.slice(0,12)}</a></span></div>
        </div></aside>
        <div className="ref-body">{chapter?<><Article slug={chapter.slug}/><nav className="ref-pager" aria-label="Adjacent chapters">
          {idx>0?<a href={"#/docs/"+chapters[idx-1].slug}><ChevronLeft size={17}/>{chapters[idx-1].title}</a>:<span/>}
          {idx<chapters.length-1&&<a href={"#/docs/"+chapters[idx+1].slug}>{chapters[idx+1].title}<ChevronRight size={17}/></a>}
        </nav></>:<article className="ref-article"><h1>Chapter unavailable</h1><a href="#/docs/problem">Open the reference contents</a></article>}</div>
      </div>
    </div>
    <div className="ref-print-edition"><h1>MORPH engineering reference</h1><p>{data.tag} · {data.sha}</p>{chapters.map(c=><Article slug={c.slug} key={c.slug} paper/>)}</div>
  </div>;
}
