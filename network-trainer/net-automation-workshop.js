// Guided network automation playbooks backed by the real simulator CLI and model.
// Every exercise runs in an isolated lab; no commands reach external devices.
const M=require('./net-model');
const {makeCLI}=require('./net-cli');
const ip=s=>M.ip(s);
const router=(id,ifaces)=>({id,kind:'router',hostname:id,ifaces,routes:[],acls:[]});
const iface=(address,prefix)=>({up:true,ip:ip(address),mask:prefix});
const PLAYBOOKS=[
{id:'baseline',title:'Device baseline automation',level:'Foundation',summary:'Standardise management identity, time and central logging on an edge router, then save and verify the running configuration.',deviceIds:['edge'],initialDevice:'edge',objectives:['Set the approved hostname','Configure the central NTP peer','Forward logs to the central collector','Set informational logging and save the configuration'],steps:[
{device:'edge',commands:['enable','configure terminal','hostname edge-01','ntp server 10.0.1.10','logging host 10.0.1.20','logging trap informational','end','write memory']}]},
{id:'switch-access',title:'Repeatable switch-port provisioning',level:'Intermediate',summary:'Provision a staff access VLAN and apply a consistent edge-port security baseline. Re-run the playbook to see why declarative changes should be safe to repeat.',deviceIds:['sw1'],initialDevice:'sw1',objectives:['Create VLAN 20 named STAFF','Set p1 to access mode in VLAN 20','Enable sticky port security with a maximum of two MAC addresses','Use restrict violation handling and save the configuration'],steps:[
{device:'sw1',commands:['enable','configure terminal','vlan 20','name STAFF','exit','interface p1','switchport mode access','switchport access vlan 20','switchport port-security','switchport port-security maximum 2','switchport port-security violation restrict','switchport port-security mac-address sticky','exit','end','write memory']}]},
{id:'ospf-standard',title:'Multi-device routing standard',level:'Advanced',summary:'Apply a repeatable OSPF template to two routers, keep user-facing LAN interfaces passive and verify adjacency plus a learned remote route.',deviceIds:['r1','r2'],initialDevice:'r1',objectives:['Set unique router IDs and OSPF process 10','Advertise the transit and local LAN networks in area 0','Keep each user LAN interface passive','Establish an OSPF neighbour and learn the remote LAN','Save both router configurations'],steps:[
{device:'r1',commands:['enable','configure terminal','router ospf 10','router-id 1.1.1.1','network 10.0.12.0 0.0.0.255 area 0','network 10.0.1.0 0.0.0.255 area 0','passive-interface eth1','end','write memory']},
{device:'r2',commands:['enable','configure terminal','router ospf 10','router-id 2.2.2.2','network 10.0.12.0 0.0.0.255 area 0','network 10.0.2.0 0.0.0.255 area 0','passive-interface eth1','end','write memory']}]}
,
{id:'controller-baseline',title:'Controller API · fleet baseline',level:'Advanced',summary:'Use a validated JSON deployment request to standardise hostname, NTP and syslog across a two-router fleet. Re-submit the same idempotency key safely.',deviceIds:['r1','r2'],initialDevice:'r1',objectives:['Inspect the controller device inventory as JSON','Validate the deployment request schema','Deploy the approved baseline to both routers','Verify configuration and saved state'],steps:[
{device:'r1',commands:['enable','configure terminal','hostname branch-01','ntp server 10.0.1.10','logging host 10.0.1.20','logging trap informational','end','write memory']},
{device:'r2',commands:['enable','configure terminal','hostname branch-02','ntp server 10.0.1.10','logging host 10.0.1.20','logging trap informational','end','write memory']}]},
{id:'json-vlan-rollout',title:'JSON intent · VLAN rollout',level:'Advanced',summary:'Translate a small JSON intent document into repeatable switch configuration. Validate VLAN IDs and trunk policy before applying changes to both access switches.',deviceIds:['sw1','sw2'],initialDevice:'sw1',objectives:['Read and validate the JSON intent','Create STAFF and VOICE VLANs','Apply the same trunk allow-list at both ends','Verify the intended VLAN and trunk state'],steps:[
{device:'sw1',commands:['enable','configure terminal','vlan 20','name STAFF','end','configure terminal','vlan 30','name VOICE','end','configure terminal','interface p2','switchport mode trunk','switchport trunk allowed vlan 20,30','end','write memory']},
{device:'sw2',commands:['enable','configure terminal','vlan 20','name STAFF','end','configure terminal','vlan 30','name VOICE','end','configure terminal','interface p1','switchport mode trunk','switchport trunk allowed vlan 20,30','end','write memory']}]},
{id:'controller-ospf-rollout',title:'Controller rollout · OSPF fabric',level:'Expert',summary:'Apply a versioned routing intent to a two-router fabric, preserve passive LAN interfaces and verify adjacency plus learned routes after deployment.',deviceIds:['r1','r2'],initialDevice:'r1',objectives:['Validate the routing intent payload','Deploy unique router IDs and area 0 networks','Keep user-facing LAN interfaces passive','Verify adjacency, learned route and saved configurations'],steps:[
{device:'r1',commands:['enable','configure terminal','router ospf 10','router-id 1.1.1.1','network 10.0.12.0 0.0.0.255 area 0','network 10.0.1.0 0.0.0.255 area 0','passive-interface eth1','end','write memory']},
{device:'r2',commands:['enable','configure terminal','router ospf 10','router-id 2.2.2.2','network 10.0.12.0 0.0.0.255 area 0','network 10.0.2.0 0.0.0.255 area 0','passive-interface eth1','end','write memory']}]}

];
function clone(x){return JSON.parse(JSON.stringify(x));}
function getPlaybook(id){return PLAYBOOKS.find(x=>x.id===id)||PLAYBOOKS[0];}
function createTopology(id){
 if(id==='controller-baseline')return{devices:{r1:router('r1',{eth0:iface('10.0.12.1',24),eth1:iface('10.0.1.1',24)}),r2:router('r2',{eth0:iface('10.0.12.2',24),eth1:iface('10.0.2.1',24)} )},links:[{a:['r1','eth0'],b:['r2','eth0'],up:true}]};
 if(id==='json-vlan-rollout'){const sw1={id:'sw1',kind:'switch',hostname:'access-sw1',ifaces:{p1:{up:true,vlan:20},p2:{up:true},p3:{up:true},p4:{up:true}},vlans:[1]},sw2={id:'sw2',kind:'switch',hostname:'access-sw2',ifaces:{p1:{up:true},p2:{up:true,vlan:20},p3:{up:true},p4:{up:true}},vlans:[1]};return{devices:{sw1,sw2},links:[{a:['sw1','p2'],b:['sw2','p1'],up:true}]};}
 if(id==='controller-ospf-rollout')return createTopology('ospf-standard');
 if(id==='switch-access')return{devices:{sw1:{id:'sw1',kind:'switch',hostname:'access-sw1',ifaces:{p1:{up:true},p2:{up:true},p3:{up:true},p4:{up:true}},vlans:[1]}},links:[]};
 if(id==='ospf-standard')return{devices:{r1:router('r1',{eth0:iface('10.0.12.1',24),eth1:iface('10.0.1.1',24)}),r2:router('r2',{eth0:iface('10.0.12.2',24),eth1:iface('10.0.2.1',24)})},links:[{a:['r1','eth0'],b:['r2','eth0'],up:true}]};
 return{devices:{edge:router('edge',{eth0:iface('10.0.1.1',24),eth1:iface('198.51.100.2',30)})},links:[]};
}
function createLab(id){const net=createTopology(id),playbook=getPlaybook(id);return{net,cli:makeCLI(net,playbook.initialDevice),device:playbook.initialDevice,output:[]};}
function evaluate(id,net){
 const checks=[];
 const add=(label,ok,detail)=>checks.push({label,ok:!!ok,detail});
 if(id==='baseline'){
  const d=net.devices.edge||{},ntp=d.ntp||{},sys=d.syslog||{},saved=d.startupConfig||'';
  add('Approved hostname',d.hostname==='edge-01','Expected hostname edge-01');
  add('Central NTP peer', (ntp.servers||[]).includes(ip('10.0.1.10')),'Expected NTP server 10.0.1.10');
  add('Central syslog destination',(sys.hosts||[]).includes(ip('10.0.1.20')),'Expected syslog host 10.0.1.20');
  add('Informational severity and saved configuration',sys.severity===6&&saved.includes('hostname edge-01')&&saved.includes('ntp server 10.0.1.10'),'Set severity 6 and save the running configuration');
 }else if(id==='controller-baseline'){
  const devices=['r1','r2'].map(id=>net.devices[id]||{});
  devices.forEach((d,i)=>{add('Fleet hostname is standardised',d.hostname===(i?'branch-02':'branch-01'),'Set the approved unique hostname on each router');add('NTP and syslog policy deployed',(d.ntp&&d.ntp.servers||[]).some(x=>M.ipStr(x)==='10.0.1.10')&&(d.syslog&&d.syslog.hosts||[]).some(x=>M.ipStr(x)==='10.0.1.20')&&d.syslog.severity===6,'Deploy NTP 10.0.1.10 and informational syslog to 10.0.1.20');add('Router configuration saved',(d.startupConfig||'').includes('hostname '+(i?'branch-02':'branch-01')),'Save the approved baseline on each router');});
 }else if(id==='json-vlan-rollout'){
  ['sw1','sw2'].forEach((id,i)=>{const d=net.devices[id]||{},port=d.ifaces&&d.ifaces[i?'p1':'p2']||{};add(id+' has STAFF and VOICE VLANs',[20,30].every(v=>(d.vlans||[]).includes(v))&&(d.vlanNames||{})[20]==='STAFF'&&(d.vlanNames||{})[30]==='VOICE','Create VLAN 20 STAFF and VLAN 30 VOICE');add(id+' trunk carries both VLANs',port.mode==='trunk'&&[20,30].every(v=>(port.allowedVlans||[]).includes(v)),'Allow VLANs 20 and 30 on the inter-switch trunk');add(id+' configuration saved',(d.startupConfig||'').includes('vlan 20')&&(d.startupConfig||'').includes('switchport trunk allowed vlan 20,30'),'Save the switch configuration');});
 }else if(id==='controller-ospf-rollout'){
  const a=net.devices.r1||{},b=net.devices.r2||{},na=M.ospfNeighbors(net,'r1'),routes=M.ospfLearned(net,'r1');
  const config=d=>d.ospf&&d.ospf.processId===10&&d.ospf.routerId!=null&&(d.ospf.networks||[]).length>=2&&(d.ospf.passiveInterfaces||[]).includes('eth1')&&(d.startupConfig||'').includes('router ospf 10');
  add('Controller deployed unique OSPF identities',config(a)&&config(b)&&a.ospf.routerId!==b.ospf.routerId,'Process 10 and unique router IDs must exist on both routers');
  add('OSPF adjacency is FULL',na.some(n=>n.id==='r2'&&n.state==='FULL'),'The transit interfaces must form an OSPF neighbour');
  add('Remote LAN route is learned',routes.some(r=>M.ipStr(r.dest)==='10.0.2.0'&&r.mask===24),'R1 must learn 10.0.2.0/24 through OSPF');
  add('Both configurations are saved',config(a)&&config(b),'Save both router configurations');
 }else if(id==='switch-access'){
  const d=net.devices.sw1||{},p=d.ifaces&&d.ifaces.p1||{},ps=p.portSecurity||{},saved=d.startupConfig||'';
  add('VLAN 20 exists and is named STAFF',(d.vlans||[]).includes(20)&&(d.vlanNames||{})[20]==='STAFF','Create VLAN 20 and name it STAFF');
  add('p1 is an access port in VLAN 20',p.mode==='access'&&Number(p.accessVlan??p.vlan)===20,'Configure p1 as an access port in VLAN 20');
  add('Port security is consistently enforced',ps.enabled===true&&ps.maximum===2&&ps.violation==='restrict'&&ps.sticky===true,'Enable sticky learning, maximum 2 and restrict violation mode');
  add('Configuration is saved',saved.includes('vlan 20')&&saved.includes('switchport access vlan 20')&&saved.includes('switchport port-security'),'Save the running configuration');
 }else{
  const a=net.devices.r1||{},b=net.devices.r2||{},na=M.ospfNeighbors(net,'r1'),routes=M.ospfLearned(net,'r1');
  const config=d=>d.ospf&&d.ospf.processId===10&&d.ospf.routerId!=null&&(d.ospf.networks||[]).length>=2&&(d.ospf.passiveInterfaces||[]).includes('eth1')&&(d.startupConfig||'').includes('router ospf 10');
  add('Both routers have unique OSPF identities',config(a)&&config(b)&&a.ospf.routerId!==b.ospf.routerId,'Configure process 10 and unique router IDs on both routers');
  add('Both transit interfaces form an adjacency',na.some(n=>n.id==='r2'&&n.state==='FULL'),'Enable OSPF on the shared transit subnet; do not make eth0 passive');
  add('The user LAN is passive on both routers',(a.ospf&&a.ospf.passiveInterfaces||[]).includes('eth1')&&(b.ospf&&b.ospf.passiveInterfaces||[]).includes('eth1'),'Keep eth1 passive to advertise the LAN without forming a neighbour there');
  add('Remote LAN route is learned',routes.some(r=>M.ipStr(r.dest)==='10.0.2.0'&&r.mask===24),'R1 should learn 10.0.2.0/24 through OSPF');
  add('Both configurations are saved',(a.startupConfig||'').includes('router ospf 10')&&(b.startupConfig||'').includes('router ospf 10'),'Save the running configuration on both routers');
 }
 const score=checks.filter(x=>x.ok).length;
 return{playbookId:id,score,total:checks.length,percent:Math.round(score/checks.length*100),passed:score===checks.length,checks};
}

/* ---------- configuration change control ---------- */
// Snapshots preserve the canonical simulator device state; they are not device backups.
function captureSnapshot(net,label){
 if(!net||!net.devices||typeof net.devices!=='object')throw new Error('A valid simulator network is required');
 return {label:String(label||'configuration snapshot'),devices:clone(net.devices)};
}
function diffSnapshots(before,after){
 if(!before||!before.devices||!after||!after.devices)return {changes:[],valid:false};
 const changes=[];
 const ids=[...new Set([...Object.keys(before.devices),...Object.keys(after.devices)])].sort();
 function walk(device,path,a,b){
  const aObj=a!==null&&typeof a==='object',bObj=b!==null&&typeof b==='object';
  if(aObj&&bObj&&!Array.isArray(a)&&!Array.isArray(b)){
   const keys=[...new Set([...Object.keys(a),...Object.keys(b)])].sort();
   for(const key of keys)walk(device,path?path+'.'+key:key,a[key],b[key]);
   return;
  }
  if(JSON.stringify(a)!==JSON.stringify(b))changes.push({device,path,before:a===undefined?null:clone(a),after:b===undefined?null:clone(b)});
 }
 for(const id of ids)walk(id,'',before.devices[id],after.devices[id]);
 return {valid:true,changes,count:changes.length};
}
function restoreSnapshot(net,snapshot){
 if(!net||!snapshot||!snapshot.devices||typeof snapshot.devices!=='object')return false;
 net.devices=clone(snapshot.devices);
 return true;
}
function evaluateCompliance(id,net){
 const result=evaluate(id,net),devices=Object.values(net&&net.devices||{});
 const saved=devices.length>0&&devices.every(d=>typeof d.startupConfig==='string'&&d.startupConfig.trim().length>0);
 const checks=result.checks.concat([{label:'Every device has a saved startup configuration',ok:saved,detail:'Save the approved running configuration on every device in this change set.'}]);
 const score=checks.filter(x=>x.ok).length;
 return {...result,checks,score,total:checks.length,percent:Math.round(score/checks.length*100),passed:score===checks.length};
}


/* ---------- simulated controller API and JSON intent ---------- */
// These endpoints are local teaching simulations; no HTTP request leaves the browser.
function inventory(net){
 const devices=Object.values(net&&net.devices||{}).sort((a,b)=>a.id.localeCompare(b.id)).map(d=>({
  id:d.id,kind:d.kind,hostname:d.hostname||d.id,
  interfaces:Object.entries(d.ifaces||{}).sort(([a],[b])=>a.localeCompare(b)).map(([name,p])=>({name,adminUp:p.up!==false,address:p.ip==null?null:M.ipStr(p.ip),prefix:p.mask??null,mode:p.mode||null,vlan:p.accessVlan??p.vlan??null,allowedVlans:Array.isArray(p.allowedVlans)?p.allowedVlans.slice().sort((a,b)=>a-b):[]})),
  saved:typeof d.startupConfig==='string'&&d.startupConfig.trim().length>0
 }));
 return {schemaVersion:1,devices};
}
function inventoryJSON(net){return JSON.stringify(inventory(net),null,2);}
function validateIntent(value){
 let data=value;
 if(typeof value==='string'){try{data=JSON.parse(value);}catch(_){return{valid:false,errors:['Payload is not valid JSON']};}}
 const errors=[];
 if(!data||typeof data!=='object'||Array.isArray(data))return{valid:false,errors:['Intent must be a JSON object']};
 if(data.schemaVersion!==1)errors.push('schemaVersion must be 1');
 if(!Array.isArray(data.devices)||!data.devices.length)errors.push('devices must be a non-empty array');
 const ids=new Set();
 for(const d of data.devices||[]){
  if(!d||typeof d!=='object'||typeof d.id!=='string'||!d.id.trim()){errors.push('Every device needs a non-empty id');continue;}
  if(ids.has(d.id))errors.push('Duplicate device id: '+d.id);ids.add(d.id);
  if(!['router','switch','host','server','firewall'].includes(d.kind))errors.push('Unsupported device kind for '+d.id);
  if(!Array.isArray(d.interfaces))errors.push('interfaces must be an array for '+d.id);
  for(const p of d.interfaces||[]){
   if(!p||typeof p.name!=='string'||!p.name)errors.push('Interface name missing on '+d.id);
   if(p.prefix!=null&&(!Number.isInteger(p.prefix)||p.prefix<0||p.prefix>32))errors.push('Invalid IPv4 prefix on '+d.id+'/'+p.name);
   if(p.allowedVlans!=null&&(!Array.isArray(p.allowedVlans)||p.allowedVlans.some(v=>!Number.isInteger(v)||v<1||v>4094)))errors.push('Invalid VLAN allow-list on '+d.id+'/'+p.name);
  }
 }
 return{valid:errors.length===0,errors,data:errors.length?undefined:data};
}
function buildDeploymentRequest(playbookId){
 const p=getPlaybook(playbookId);
 return {method:'POST',path:'/api/v1/deployments',body:{schemaVersion:1,idempotencyKey:'playbook:'+p.id,playbookId:p.id,steps:clone(p.steps)}};
}
function validateDeploymentRequest(request){
 const errors=[];
 if(!request||request.method!=='POST'||request.path!=='/api/v1/deployments')errors.push('Only POST /api/v1/deployments is supported');
 const b=request&&request.body;
 if(!b||b.schemaVersion!==1||typeof b.idempotencyKey!=='string'||!b.idempotencyKey.trim())errors.push('Deployment body requires schemaVersion 1 and an idempotencyKey');
 const p=b&&getPlaybook(b.playbookId);
 if(!p||p.id!==b.playbookId)errors.push('Unknown playbook');
 if(!Array.isArray(b&&b.steps)||!b.steps.length)errors.push('Deployment steps must be a non-empty array');
 for(const step of b&&b.steps||[]){
  if(!p||!p.deviceIds.includes(step.device))errors.push('Device is outside the playbook scope: '+step.device);
  if(!Array.isArray(step.commands)||!step.commands.length||step.commands.some(c=>typeof c!=='string'||!c.trim()))errors.push('Each step requires non-empty command strings');
 }
 return{valid:errors.length===0,errors};
}
function executeDeployment(lab,request,cache){
 const validation=validateDeploymentRequest(request);
 if(!validation.valid)return{status:400,body:{accepted:false,errors:validation.errors}};
 const key=request.body.idempotencyKey;
 if(cache&&cache[key])return{status:200,body:{...cache[key].body,replayed:true}};
 const results=[];
 for(const step of request.body.steps){
  lab.cli.on(step.device);
  for(const command of step.commands){const result=lab.cli.run(command);results.push({device:step.device,command,code:result.code,out:result.out||''});if(result.code!==0)return{status:422,body:{accepted:false,failed:results[results.length-1],results}};}
 }
 const response={status:202,body:{accepted:true,deploymentId:'deployment:'+key,playbookId:request.body.playbookId,replayed:false,commands:results.length,results}};
 if(cache)cache[key]=response;
 return response;
}

module.exports={PLAYBOOKS,getPlaybook,createTopology,createLab,evaluate,clone,captureSnapshot,diffSnapshots,restoreSnapshot,evaluateCompliance,inventory,inventoryJSON,validateIntent,buildDeploymentRequest,validateDeploymentRequest,executeDeployment};
