'use strict';
globalThis.RouteChrome = (() => {
  const clean = v => typeof v === 'string' ? v.trim() : '';
  const domain = input => {
    let v = clean(input), sub = v.startsWith('*.');
    if (sub) v = v.slice(2);
    if (!v || /[\s\\]/u.test(v) || (!/^https?:\/\//i.test(v) && /[/:?#@%]/u.test(v))) throw Error('دامنه یا لینک معتبر وارد کن.');
    let u; try { u = new URL(/^https?:\/\//i.test(v) ? v : 'https://' + v); } catch { throw Error('دامنه نامعتبر است.'); }
    const h = u.hostname.toLowerCase().replace(/\.$/, '');
    if (u.username || u.password || h.length > 253 || !h.includes('.') || /^\d+(?:\.\d+){3}$/.test(h) || h.endsWith('.localhost') || h.split('.').some(l => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(l))) throw Error('یک دامنهٔ عمومی وارد کن، نه IP یا آدرس محلی.');
    return (sub ? '*.' : '') + h;
  };
  function validate(s) {
    if (!s || typeof s.enabled !== 'boolean' || !Array.isArray(s.profiles) || !Array.isArray(s.rules) || s.profiles.length > 50 || s.rules.length > 250) throw Error('تنظیمات نامعتبر است (حداکثر ۵۰ پروفایل و ۲۵۰ قانون).');
    const ids = new Set(), hosts = new Set();
    const profiles = s.profiles.map(p => {
      const id = clean(p.id), name = clean(p.name), rawServer = clean(p.server), port = Number(p.port);
      if (/[/:?#@%*]/u.test(rawServer)) throw Error('برای سرور فقط نام دامنه را وارد کن؛ پورت در فیلد جداست.');
      const server = domain(rawServer);
      if (!/^[\w-]{1,60}$/.test(id) || ids.has(id) || !name || name.length > 64 || id === 'direct' || server.startsWith('*.') || !Number.isInteger(port) || port < 1 || port > 65535) throw Error('نام، نوع یا پورت پروفایل معتبر نیست.');
      ids.add(id); return {id,name,server,port};
    });
    const rules = s.rules.map(r => {
      const host = domain(r.host), id = clean(r.id);
      if (hosts.has(host)) throw Error('قانون تکراری: ' + host);
      if (id !== 'direct' && !ids.has(id)) throw Error('پروفایل قانون پیدا نشد.');
      hosts.add(host); return {host,id};
    });
    if (s.enabled && !rules.length) throw Error('اول حداقل یک قانون اضافه کن.');
    return {enabled:s.enabled,profiles,rules};
  }
  function pac(s) {
    const p = new Map(s.profiles.map(x => [x.id, 'HTTPS '+x.server+':'+x.port]));
    const rr = s.rules.map(r => {
      const wild = r.host.startsWith('*.');
      return [wild ? r.host.slice(2) : r.host, wild, r.id==='direct' ? 'DIRECT' : p.get(r.id)];
    }).sort((a,b) => b[0].length - a[0].length || Number(a[1])-Number(b[1]));
    return 'function FindProxyForURL(url,host){host=host.toLowerCase().replace(/\\.$/,"");var rules='+JSON.stringify(rr)+';for(var i=0;i<rules.length;i++){var r=rules[i],d=r[0];if(host===d||(r[1]&&host.length>d.length&&host.slice(-(d.length+1))==="."+d))return r[2];}return "DIRECT";}';
  }
  return {domain,validate,pac};
})();
