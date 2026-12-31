import test from 'node:test';
import assert from 'node:assert/strict';
import {mapRequest,rewriteURL,rewriteAbsoluteURLs,rewriteCookie,rewriteCSS,upstreamHeaders} from '../src/policy.js';
import {createHandler} from '../src/index.js';
const publicOrigin='https://direct.byrpt.example.com', mainOrigin='https://byrpt.example.com', upstream='https://byr.pt';
const env={PUBLIC_HOST:'byrpt.example.com',DIRECT_HOST:'direct.byrpt.example.com',PROXY_ENABLED:'true',UPSTREAM_TRANSPORT:'worker'};
const map=s=>mapRequest(new URL(publicOrigin+s));
const rewrite=(s,force=false)=>rewriteURL(s,upstream+'/details.php?id=1',publicOrigin,force);

test('ordinary path and original query preserved',()=>{
  assert.equal(map('/api/getdata.php?foo=a%20b&foo=2&proxy=1').upstream.href,upstream+'/api/getdata.php?foo=a%20b&foo=2&proxy=1');
  assert.equal(map('/styles/theme.css').direct,false);
});
test('both optional endpoints default to direct and switch is consumed',()=>{
  for(const p of ['/download.php','/torrentrss.php']){
    assert.equal(map(p+'?id=2').direct,true);
    assert.equal(map(p+'?proxy=0&id=2').upstream.href,upstream+p+'?id=2');
    assert.equal(map(p+'?id=a%20b&proxy=1&id=2').direct,false);
    assert.equal(map(p+'?id=a%20b&proxy=1&id=2').upstream.href,upstream+p+'?id=a%20b&id=2');
  }
});
test('relative special links, ordinary links, tracker and external links',()=>{
  assert.equal(rewrite('download.php?id=1'),upstream+'/download.php?id=1');
  assert.equal(rewrite('/torrentrss.php'),upstream+'/torrentrss.php');
  assert.equal(rewrite('/download.php?id=1&proxy=1'),publicOrigin+'/download.php?id=1&proxy=1');
  assert.equal(rewrite('/download.php?id=1',true),publicOrigin+'/download.php?id=1&proxy=1');
  assert.equal(rewrite('https://byr.pt/details.php?id=2'),publicOrigin+'/details.php?id=2');
  assert.equal(rewrite('/js/common.js'),'/js/common.js');
  assert.equal(rewrite('//byr.pt/pic/a.png'),publicOrigin+'/pic/a.png');
  assert.equal(rewrite('https://byr.pt.evil.example/foo'),'https://byr.pt.evil.example/foo');
  assert.equal(rewrite('https://else.example/'),'https://else.example/');
  assert.equal(rewrite('/announce.php?passkey=mock'),upstream+'/announce.php?passkey=mock');
});
test('text/CSS rewriting does not touch outside host',()=>{
  assert.equal(rewriteAbsoluteURLs('const u="https://byr.pt/api/x.php"; const v="https://byr.pt.evil.example";',upstream,publicOrigin),
    'const u="https://direct.byrpt.example.com/api/x.php"; const v="https://byr.pt.evil.example";');
  assert.equal(rewriteCSS('a{background:url(https://byr.pt/pic/a.png)}',upstream,publicOrigin),
    'a{background:url(https://direct.byrpt.example.com/pic/a.png)}');
});
test('cookie scope and origin headers',()=>{
  assert.equal(rewriteCookie('sid=abc; Domain=.byr.pt; Secure; HttpOnly'),'sid=abc; Secure; HttpOnly');
  assert.equal(rewriteCookie('sid=abc; Domain=evil.example'),null);
  const h=upstreamHeaders(new Request(publicOrigin,{headers:{origin:publicOrigin,referer:publicOrigin+'/index.php',cookie:'CF_Authorization=secret; sid=test','cf-access-jwt-assertion':'secret'}}),publicOrigin);
  assert.equal(h.get('origin'),upstream);
  assert.equal(h.get('referer'),upstream+'/index.php');
  assert.equal(h.get('cookie').trim(),'sid=test');
  assert.equal(h.has('cf-access-jwt-assertion'),false);
});
test('direct endpoint never contacts upstream',async()=>{
  const handler=createHandler(()=>{throw Error('should not fetch');});
  const res=await handler(new Request(publicOrigin+'/download.php?id=2'),env);
  assert.equal(res.status,302);
  assert.equal(res.headers.get('location'),upstream+'/download.php?id=2');
});
test('forced download streams original bytes and preserves query',async()=>{
  const bytes=new Uint8Array([0,255,7,8,128,13]);
  const handler=createHandler(async (url,opts)=>{
    assert.equal(url,upstream+'/download.php?id=2');
    assert.equal(opts.redirect,'manual');assert.equal(opts.cache,'no-store');
    return new Response(bytes,{headers:{'content-type':'application/x-bittorrent','content-disposition':'attachment; filename=test.torrent'}});
  });
  const res=await handler(new Request(publicOrigin+'/download.php?id=2&proxy=1'),env);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()),bytes);
  assert.equal(res.headers.get('cache-control'),'private, no-store');
});
test('manual redirect and multiple cookies',async()=>{
  const handler=createHandler(async()=>new Response(null,{status:302,headers:[['location','/login'],['set-cookie','a=1; Domain=byr.pt; Secure'],['set-cookie','b=2; Path=/; HttpOnly']]}));
  const res=await handler(new Request(publicOrigin+'/index.php'),env);
  assert.equal(res.headers.get('location'),publicOrigin+'/login');
  assert.deepEqual(res.headers.getSetCookie(),['a=1; Secure; Domain=byrpt.example.com','b=2; Path=/; HttpOnly; Domain=byrpt.example.com']);
});
test('RSS forced mode retains original XML',async()=>{
  const handler=createHandler(async()=>new Response('<rss><link>https://byr.pt/download.php?id=1&amp;x=2</link></rss>',{headers:{'content-type':'application/rss+xml'}}));
  const res=await handler(new Request(publicOrigin+'/torrentrss.php?proxy=1'),env);
  assert.equal(await res.text(),'<rss><link>https://byr.pt/download.php?id=1&amp;x=2</link></rss>');
});
test('reject unknown host and disallowed direct POST',async()=>{
  const handler=createHandler(()=>{throw Error('should not fetch');});
  assert.equal((await handler(new Request('https://wrong.example/'),env)).status,421);
  assert.equal((await handler(new Request(publicOrigin+'/download.php',{method:'POST'}),env)).status,405);
});
test('RSS CDATA preserves literal ampersands',async()=>{
  const handler=createHandler(async()=>new Response('<link><![CDATA[https://byr.pt/download.php?id=1&x=2]]></link>',{headers:{'content-type':'application/rss+xml'}}));
  assert.equal(await (await handler(new Request(publicOrigin+'/torrentrss.php?proxy=1'),env)).text(),
  '<link><![CDATA[https://byr.pt/download.php?id=1&x=2]]></link>');
});

test('OSS resolver preserves original query, consumes switch, and retains local URL',()=>{
  for (const path of ['/oss','/oss/userfiles/object']) {
    assert.equal(map(path+'?signature=a%20b&proxy=1&signature=2').upstream.href,upstream+path+'?signature=a%20b&signature=2');
    assert.equal(map(path).direct,false);
    assert.equal(map(path).oss,true);
    assert.equal(map(path+'?proxy=1').forced,true);
    assert.equal(rewrite(upstream+path),publicOrigin+path);
    assert.equal(rewrite(upstream+path+'?id=1&proxy=1'),publicOrigin+path+'?id=1&proxy=1');
  }
  assert.equal(map('/oss-other?proxy=1').oss,undefined);
  assert.equal(rewrite('https://oss.byr.pt/file'),'https://oss.byr.pt/file');
});
test('OSS direct mode asks main site once and returns original 302',async()=>{
  const destination='https://oss.byr.pt/bucket/object?sign=a%2Bb&ttl=1';
  let calls=0;
  const handler=createHandler(async(url,opts)=>{
    calls++;
    assert.equal(url,upstream+'/oss/userfiles/object');
    assert.equal(opts.redirect,'manual');
    return new Response(null,{status:302,headers:{location:destination}});
  });
  for (const flag of ['', '?proxy=0']) {
    const res=await handler(new Request(publicOrigin+'/oss/userfiles/object'+flag),env);
    assert.equal(res.status,302);
    assert.equal(res.headers.get('location'),destination);
  }
  assert.equal(calls,2);
});
test('OSS forced mode follows exactly one signed redirect without credentials',async()=>{
  const destination='https://oss.byr.pt/bucket/object?sign=a%2Bb&ttl=1';
  const binary=new Uint8Array([255,216,42,255,217]);
  const seen=[];
  const handler=createHandler(async(url,opts)=>{
    seen.push(url);
    assert.equal(opts.redirect,'manual');
    if(seen.length===1) {
      assert.equal(url,upstream+'/oss/userfiles/object?x=a%20b');
      assert.equal(opts.headers.get('cookie'),'sid=mock');
      return new Response(null,{status:302,headers:{location:destination}});
    }
    assert.equal(url,destination);
    assert.equal(opts.headers.get('range'),'bytes=0-4');
    for (const k of ['cookie','authorization','cf-access-jwt-assertion','referer','origin','x-custom-secret']) assert.equal(opts.headers.has(k),false);
    return new Response(binary,{status:206,headers:{'content-type':'image/jpeg','content-range':'bytes 0-4/5','set-cookie':'evil=x','clear-site-data':'"cookies"','refresh':'0;url=https://evil.example'}});
  });
  const request=new Request(publicOrigin+'/oss/userfiles/object?x=a%20b&proxy=1',{headers:{cookie:'sid=mock',authorization:'Bearer mock','cf-access-jwt-assertion':'mock',referer:publicOrigin,origin:publicOrigin,range:'bytes=0-4','x-custom-secret':'mock'}});
  const res=await handler(request,env);
  assert.deepEqual(seen,[upstream+'/oss/userfiles/object?x=a%20b',destination]);
  assert.equal(res.status,206);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()),binary);
  assert.equal(res.headers.get('content-range'),'bytes 0-4/5');
  assert.equal(res.headers.has('set-cookie'),false);
  assert.equal(res.headers.has('refresh'),false);
  assert.equal(res.headers.has('clear-site-data'),false);
});
test('OSS forced mode rejects arbitrary hosts, schemes, credentials and ports',async()=>{
  for (const destination of ['https://oss.byr.pt.evil.example/foo','http://oss.byr.pt/foo','https://oss.byr.pt:8443/foo','https://evil@oss.byr.pt/foo','https://127.0.0.1/foo']) {
    let calls=0;
    const handler=createHandler(async()=>{calls++;return new Response(null,{status:302,headers:{location:destination}})});
    const res=await handler(new Request(publicOrigin+'/oss/a?proxy=1'),env);
    assert.equal(res.status,502);
    assert.equal(calls,1);
  }
});
test('OSS forced mode refuses second redirect',async()=>{
  let calls=0;
  const handler=createHandler(async()=>{calls++;return new Response(null,{status:302,headers:{location:'https://oss.byr.pt/object'}})});
  const res=await handler(new Request(publicOrigin+'/oss/a?proxy=1'),env);
  assert.equal(res.status,502);
  assert.equal(calls,2);
});
test('OSS HEAD preserved, POST rejected and active files isolated',async()=>{
  const seen=[];
  const handler=createHandler(async(url,opts)=>{
    seen.push(opts.method);
    if(url.startsWith(upstream+'/')) return new Response(null,{status:302,headers:{location:'https://oss.byr.pt/object'}});
    return new Response(null,{headers:{'content-type':'text/html','content-length':'5'}});
  });
  const res=await handler(new Request(publicOrigin+'/oss/a?proxy=1',{method:'HEAD'}),env);
  assert.deepEqual(seen,['HEAD','HEAD']);
  assert.equal(res.body,null);
  assert.equal(res.headers.get('content-disposition'),'attachment');
  assert.equal(res.headers.get('content-security-policy'),"sandbox; default-src 'none'");
  assert.equal((await handler(new Request(publicOrigin+'/oss/a',{method:'POST'}),env)).status,405);
  assert.equal(seen.length,2);
});

test('main and direct hosts apply isolated defaults with explicit override',async()=>{
  const calls=[];
  const handler=createHandler(async(url,opts)=>{calls.push(url);return new Response('ok',{headers:{'content-type':'text/plain'}})});
  for(const p of ['/download.php','/torrentrss.php']){
    assert.equal((await handler(new Request(mainOrigin+p),env)).status,200);
    assert.equal((await handler(new Request(publicOrigin+p),env)).status,302);
    assert.equal((await handler(new Request(mainOrigin+p+'?proxy=0'),env)).status,302);
    assert.equal((await handler(new Request(publicOrigin+p+'?proxy=1'),env)).status,200);
  }
  assert.deepEqual(calls,[upstream+'/download.php',upstream+'/download.php',upstream+'/torrentrss.php',upstream+'/torrentrss.php']);
});
test('forced host rewrites both OSS URL forms, direct host leaves OSS target alone',()=>{
  const asset='https://oss.byr.pt/file?sign=a%2Bb&proxy=original';
  assert.equal(rewriteURL(asset,upstream,mainOrigin,true),mainOrigin+'/__oss/file?sign=a%2Bb&proxy=original');
  assert.equal(rewriteURL(asset,upstream,publicOrigin,false),asset);
  assert.equal(rewriteURL('/oss/x',upstream,mainOrigin,true),mainOrigin+'/oss/x?proxy=1');
  assert.equal(rewriteURL('/oss/x?proxy=0',upstream,mainOrigin,true),mainOrigin+'/oss/x?proxy=0');
  assert.equal(rewriteURL('/oss/x?proxy=1',upstream,publicOrigin,false),publicOrigin+'/oss/x?proxy=1');
  assert.equal(rewriteURL('/download.php?id=1',upstream,mainOrigin,true),mainOrigin+'/download.php?id=1&proxy=1');
  assert.equal(rewriteAbsoluteURLs('x="https://oss.byr.pt/file"',upstream,mainOrigin,true),'x="'+mainOrigin+'/__oss/file"');
  assert.equal(rewriteCSS('a{background:url(https://oss.byr.pt/file)}',upstream,mainOrigin,true),'a{background:url('+mainOrigin+'/__oss/file)}');
});
test('main OSS default forces one hop, proxy=0 returns actual 302',async()=>{
  let calls=0;
  const handler=createHandler(async(url)=>{
    calls++;
    return url.startsWith(upstream+'/') ? new Response(null,{status:302,headers:{location:'https://oss.byr.pt/resource'}}) : new Response('image',{headers:{'content-type':'image/png'}});
  });
  const first=await handler(new Request(mainOrigin+'/oss/x?proxy=0'),env);
  assert.equal(first.status,302);
  assert.equal(first.headers.get('location'),'https://oss.byr.pt/resource');
  assert.equal(calls,1);
  assert.equal((await handler(new Request(mainOrigin+'/oss/x'),env)).status,200);
  assert.equal(calls,3);
});
test('internal OSS mount forwards signed query unchanged without original credentials',async()=>{
  let calls=0;
  const handler=createHandler(async(url,opts)=>{
    calls++;
    assert.equal(url,'https://oss.byr.pt/a?sign=a%2Bb&proxy=original');
    assert.equal(opts.headers.has('cookie'),false);
    return new Response(new Uint8Array([1,2,255]),{headers:{'content-type':'image/png','set-cookie':'bad=1'}});
  });
  const res=await handler(new Request(mainOrigin+'/__oss/a?sign=a%2Bb&proxy=original',{headers:{cookie:'sid=test'}}),env);
  assert.equal(calls,1);
  assert.deepEqual(new Uint8Array(await res.arrayBuffer()),new Uint8Array([1,2,255]));
  assert.equal(res.headers.has('set-cookie'),false);
});
test('shared cookie Domain applies on both hosts and respects deletion and Host prefix',async()=>{
  const handler=createHandler(async()=>new Response(null,{status:302,headers:[
    ['location','/login'],
    ['set-cookie','sid=abc; Domain=byr.pt; Path=/; Secure; HttpOnly'],
    ['set-cookie','old=; Max-Age=0; Path=/; Secure'],
    ['set-cookie','__Host-strict=sample; Path=/; Secure; HttpOnly']
  ]}));
  for(const o of [mainOrigin,publicOrigin]){
    const res=await handler(new Request(o+'/index.php'),env);
    assert.deepEqual(res.headers.getSetCookie(),[
      'sid=abc; Path=/; Secure; HttpOnly; Domain=byrpt.example.com',
      'old=; Max-Age=0; Path=/; Secure; Domain=byrpt.example.com',
      '__Host-strict=sample; Path=/; Secure; HttpOnly'
    ]);
  }
});
test('disabled staging and unexpected host cannot reach upstream',async()=>{
  const handler=createHandler(()=>{throw Error('should not fetch');});
  assert.equal((await handler(new Request(mainOrigin),{...env,PROXY_ENABLED:'false'})).status,503);
  assert.equal((await handler(new Request('https://worker.workers.dev/'),env)).status,421);
});

test('gateway used for both hosts and forwards POST once with correct context', async()=>{
  const calls=[];
  const EGRESS={async fetch(url,opts){
    assert.equal(this,EGRESS);
    calls.push([url,opts.method,opts.redirect,opts.headers.get('cookie'),
      opts.body ? await new Response(opts.body).text() : null]);
    return new Response('ok');
  }};
  const handler=createHandler(()=>assert.fail('unexpected Worker egress'));
  const config={...env,UPSTREAM_TRANSPORT:'gateway',EGRESS};
  assert.equal((await handler(new Request(mainOrigin+'/login'),config)).status,200);
  assert.equal((await handler(new Request(publicOrigin+'/api/login',{method:'POST',body:'mock=1',headers:{cookie:'sid=mock'}}),config)).status,200);
  assert.deepEqual(calls,[[upstream+'/login','GET','manual',null,null],[upstream+'/api/login','POST','manual','sid=mock','mock=1']]);
});

test('gateway covers forced optional routes and both OSS hops, direct redirects need no binding',async()=>{
  const seen=[];
  const handler=createHandler(()=>assert.fail('unexpected Worker egress'));
  const config={...env,UPSTREAM_TRANSPORT:'gateway',EGRESS:{async fetch(url,opts){
    seen.push(url);
    if(url===upstream+'/oss/x') return new Response(null,{status:302,headers:{location:'https://oss.byr.pt/a?sign=x'}});
    return new Response('ok');
  }}};
  assert.equal((await handler(new Request(publicOrigin+'/download.php?proxy=1&id=1'),config)).status,200);
  assert.equal((await handler(new Request(mainOrigin+'/torrentrss.php'),config)).status,200);
  assert.equal((await handler(new Request(mainOrigin+'/oss/x'),config)).status,200);
  assert.equal((await handler(new Request(mainOrigin+'/__oss/b'),config)).status,200);
  assert.equal((await handler(new Request(publicOrigin+'/download.php'),{...config,EGRESS:undefined})).status,302);
  assert.equal((await handler(new Request(mainOrigin+'/torrentrss.php?proxy=0'),config)).status,302);
  assert.deepEqual(seen,[upstream+'/download.php?id=1',upstream+'/torrentrss.php',upstream+'/oss/x','https://oss.byr.pt/a?sign=x','https://oss.byr.pt/b']);
});

test('gateway failure is closed, without retry or fallback; explicit worker rollback works',async()=>{
  let workerCalls=0, gatewayCalls=0;
  const handler=createHandler(async()=>{workerCalls++;return new Response('worker');});
  const req=()=>new Request(mainOrigin+'/login',{method:'POST',body:'mock=1'});
  assert.equal((await handler(req(),{...env,UPSTREAM_TRANSPORT:undefined})).status,503);
  assert.equal((await handler(req(),{...env,UPSTREAM_TRANSPORT:'invalid'})).status,503);
  assert.equal((await handler(req(),{...env,UPSTREAM_TRANSPORT:'gateway',EGRESS:{async fetch(){gatewayCalls++;throw Error('network');}}})).status,502);
  assert.equal(gatewayCalls,1);
  assert.equal(workerCalls,0);
  assert.equal(await (await handler(req(),env)).text(),'worker');
  assert.equal(workerCalls,1);
});
