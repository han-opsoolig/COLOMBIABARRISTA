import {gateway} from './public-radio-gateway.mjs';
import {readFileSync} from 'node:fs';
// Refuses to launch until explicitly bound to existing, verified local endpoint.
// No default public listener. Config file should be service-owned.
if(process.env.CB_RADIO_GATEWAY_ENABLED!=='1')throw Error('gate_disabled');
const path=process.env.CB_RADIO_GATEWAY_CONFIG;if(!path?.startsWith('/'))throw Error('explicit_config_required');
const cfg=JSON.parse(readFileSync(path,'utf8'));if(cfg.enabled!==true)throw Error('gate_disabled');
const port=Number(process.env.CB_RADIO_GATEWAY_LOOPBACK_PORT);
if(!Number.isSafeInteger(port)||port<1024||port>65535)throw Error('local_port_required');
const server=gateway(cfg);server.listen(port,'127.0.0.1');
