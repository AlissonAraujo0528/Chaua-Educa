const validCommit=value=>typeof value==='string'&&/^[0-9a-f]{40}$/i.test(value);

// A version identifies static releases. A deployment can also provide its
// exact commit in the page or via the same-origin dev-server header.
export function readBuildProvenance({probeServer=false,target=null}={}){
 const build=target||{gitCommit:null,gitCommitSource:null};
 if(typeof location==='undefined'||typeof document==='undefined')return build;
 const embedded=/** @type {HTMLMetaElement | null} */ (document.querySelector('meta[name="chaua-git-commit"]'))?.content;
 const declared=new URLSearchParams(location.search).get('perf-commit');
 if(validCommit(embedded))return Object.assign(build,{gitCommit:embedded.toLowerCase(),gitCommitSource:'build'});
 if(validCommit(declared))return Object.assign(build,{gitCommit:declared.toLowerCase(),gitCommitSource:'url'});
 if(probeServer&&typeof fetch==='function'&&!build._probing){
  build._probing=true;
  const page=new URL(location.href);
  page.search='?chaua-build-info=1';
  page.hash='';
  void fetch(page,{method:'HEAD',cache:'no-store',redirect:'error'}).then(response=>{
   if(!response.ok)return;
   const commit=response.headers.get('X-Chaua-Git-Commit');
   if(validCommit(commit))Object.assign(build,{gitCommit:commit.toLowerCase(),gitCommitSource:'build',
    dirty:response.headers.get('X-Chaua-Git-Dirty')==='true'});
  }).catch(()=>{});
 }
 return build;
}
