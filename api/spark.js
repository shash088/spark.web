const { createClient } = require('@libsql/client');
const {randomBytes,randomInt,createHash} = require('node:crypto');
const QRCode = require('../vendor/QRCode');

let client, ready;

function fail(status,message) {
  throw Object.assign(new Error(message),{status});
}
async function database() {
  if (!process.env.TURSO_DATABASE_URL || !process.env.TURSO_AUTH_TOKEN)
    fail(503,'Social features are awaiting campus setup.');
  client ||= createClient({
    url:process.env.TURSO_DATABASE_URL, authToken:process.env.TURSO_AUTH_TOKEN
  });
  ready ||= client.batch([
    'CREATE TABLE IF NOT EXISTS people(id TEXT PRIMARY KEY,name TEXT NOT NULL,session TEXT UNIQUE NOT NULL)',
    'CREATE TABLE IF NOT EXISTS groups(id TEXT PRIMARY KEY,name TEXT NOT NULL,owner TEXT NOT NULL,invite TEXT UNIQUE NOT NULL)',
    'CREATE TABLE IF NOT EXISTS members(group_id TEXT,person TEXT,PRIMARY KEY(group_id,person))',
    'CREATE TABLE IF NOT EXISTS friends(lo TEXT,hi TEXT,sender TEXT,accepted INTEGER DEFAULT 0,PRIMARY KEY(lo,hi))'
  ],'write').catch(e=>{ready=undefined; throw e;});
  await ready;
  return client;
}
const statement=(sql,...args)=>({sql,args});
const token=()=>randomBytes(24).toString('base64url');
const digest=value=>createHash('sha256').update(value).digest('hex');

function title(value) {
  if (typeof value!=='string' || !value.trim() || value.trim().length>44)
    fail(400,'Enter a name up to 44 characters.');
  return value.trim();
}
async function allocate(db,prefix,makeStatements) {
  for(let attempt=0;attempt<40;attempt++){
    const id=prefix+String(randomInt(100000)).padStart(5,'0');
    try {await db.batch(makeStatements(id),'write'); return id;}
    catch(e){if(!String(e.message).includes('UNIQUE constraint failed'))throw e;}
  }
  fail(503,'Could not reserve an ID. Try again.');
}
function svg(value) {
  const qr=new QRCode(-1,0);
  qr.addData(value); qr.make();
  const size=qr.getModuleCount();
  const blocks=[];
  for(let y=0;y<size;y++) for(let x=0;x<size;x++)
    if(qr.isDark(y,x))blocks.push(`M${x+4},${y+4}h1v1h-1z`);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size+8} ${size+8}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="white"/><path d="${blocks.join('')}"/></svg>`;
}
module.exports=async function handler(req,res) {
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  try {
    const url=new URL(req.url,'https://spark.invalid');
    const route=url.searchParams.get('route') || url.pathname.split('/').pop();
    const post=req.method==='POST';
    if(!post && req.method!=='GET')fail(405,'Unsupported method.');
    if(post && req.headers['sec-fetch-site']==='cross-site')fail(403,'Open SPARK first.');
    const cookies=req.headers.cookie || '';
    const session=/(?:^|;\s*)spark_session=([\w-]{32})(?:;|$)/.exec(cookies)?.[1];
    if(!post && route==='me' && !session)return res.json(null);
    const db=await database();
    const rows=async(sql,...args)=>(await db.execute(statement(sql,...args))).rows;
    const me=session ? (await rows('SELECT id,name FROM people WHERE session=?',digest(session)))[0] : null;
    let body=req.body || {};
    if(typeof body==='string'){
      try {body=JSON.parse(body);} catch {fail(400,'Invalid JSON.');}
    }
    if(!body || typeof body!=='object')fail(400,'Invalid request.');
    if(!post && route==='me')return res.json(me || null);
    if(post && route==='profile'){
      if(me)return res.json(me);
      const name=title(body.name), secret=token();
      const id=await allocate(db,'I',id=>[
        statement('INSERT INTO people VALUES(?,?,?)',id,name,digest(secret))
      ]);
      res.setHeader('Set-Cookie',`spark_session=${secret}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=31536000`);
      return res.status(201).json({id,name});
    }
    if(!me)fail(401,'Create your SPARK profile first.');
    if(!post && route==='social'){
      const groups=await rows(`SELECT g.id,g.name,g.owner,
        CASE WHEN g.owner=? THEN g.invite END AS invite,
        (SELECT COUNT(*) FROM members WHERE group_id=g.id) AS size
        FROM groups g JOIN members m ON g.id=m.group_id WHERE m.person=? ORDER BY g.name`,me.id,me.id);
      const friends=await rows(`SELECT p.id,p.name,f.accepted,(f.sender<>?) AS incoming
        FROM friends f JOIN people p ON p.id=CASE WHEN f.lo=? THEN f.hi ELSE f.lo END
        WHERE f.lo=? OR f.hi=? ORDER BY p.name`,me.id,me.id,me.id,me.id);
      return res.json({friends,groups});
    }
    if(!post && route==='qr'){
      const value=url.searchParams.get('value') || '';
      if(!/^(I\d{5}|spark:S\d{5}:[\w-]{32})$/.test(value))fail(400,'Invalid QR.');
      res.setHeader('Content-Type','image/svg+xml');
      return res.send(svg(value));
    }
    if((!post && route==='find') || (post && route==='friend')){
      const id=String(post ? body.id : url.searchParams.get('id')).toUpperCase();
      if(!/^I\d{5}$/.test(id) || id===me.id)fail(400,'Enter another student’s ID.');
      const person=(await rows('SELECT id,name FROM people WHERE id=?',id))[0];
      if(!person)fail(404,'Student not found.');
      if(!post)return res.json(person);
      const [lo,hi]=[id,me.id].sort();
      if(body.accept===true){
        const changed=await db.execute(statement(
          'UPDATE friends SET accepted=1 WHERE lo=? AND hi=? AND sender=?',lo,hi,id));
        if(!changed.rowsAffected)fail(404,'No incoming request.');
      }else if(body.remove===true){
        await db.execute(statement('DELETE FROM friends WHERE lo=? AND hi=?',lo,hi));
      }else{
        await db.execute(statement('INSERT OR IGNORE INTO friends(lo,hi,sender) VALUES(?,?,?)',lo,hi,me.id));
      }
      return res.json({ok:true});
    }
    if(post && route==='group'){
      const name=title(body.name),invite=token();
      const id=await allocate(db,'S',id=>[
        statement('INSERT INTO groups VALUES(?,?,?,?)',id,name,me.id,invite),
        statement('INSERT INTO members VALUES(?,?)',id,me.id)
      ]);
      return res.status(201).json({id,name,invite});
    }
    if(post && route==='join'){
      const {id,invite}=body;
      if(typeof id!=='string'||typeof invite!=='string'||
        !/^S\d{5}$/.test(id)||!/^[\w-]{32}$/.test(invite))fail(400,'Invalid invite.');
      const group=(await rows('SELECT id,name FROM groups WHERE id=? AND invite=?',id,invite))[0];
      if(!group)fail(404,'Invite not found.');
      await db.execute(statement('INSERT OR IGNORE INTO members VALUES(?,?)',id,me.id));
      return res.json(group);
    }
    fail(404,'Action not found.');
  }catch(e){
    return res.status(e.status || 500).json({error:e.status ? e.message : 'SPARK could not complete this request.'});
  }
};
