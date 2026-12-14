#!/usr/bin/env node
// Repeat the complete menu -> class selection -> run -> checkpoint -> menu
// lifecycle to catch cross-run state leakage that short unit tests miss.
// Usage: NP_STRESS_CYCLES=100 node scripts/stress.js
'use strict';

const assert=require('node:assert/strict');
const path=require('node:path');
const H=require('./lib/harness');

const cycles=Number(process.env.NP_STRESS_CYCLES||50);
if(!Number.isSafeInteger(cycles)||cycles<1||cycles>500){
  console.error('STRESS FAILED: NP_STRESS_CYCLES must be an integer from 1 to 500');
  process.exit(2);
}

async function main(){
  const bundle=H.loadBundle(path.join(__dirname,'..','index.html'));
  const {dom,win}=H.createWindow(bundle,{desktop:true,seed:20261213});
  try{
    const boot=H.bootGame(win,bundle,{desktop:true});
    assert.equal(boot.thrown,null,`boot failed: ${boot.thrown}`);
    const qa=win.__npQA,doc=win.document,clock=H.frameClock(16);
    const classes=['balanced','scout','vanguard','engineer'];
    let checkpointBytes=0;
    for(let cycle=0;cycle<cycles;cycle++){
      const shipClass=classes[cycle%classes.length];
      const card=doc.querySelector(`.shipClassCard[data-ship-class="${shipClass}"]`);
      assert(card,`missing ${shipClass} class selector`);
      card.click();
      doc.getElementById('startBtn').click();
      doc.querySelector('.dbtn[data-d="2"]').click();
      doc.getElementById('diffOkBtn').click();
      clock.run(win,100,16);
      assert.equal(qa.getState(),'playing',`cycle ${cycle+1}: fresh run did not settle`);
      assert.equal(qa.getPlayer().shipClass,shipClass,`cycle ${cycle+1}: selected class was not applied`);
      assert(qa.forceSave(),`cycle ${cycle+1}: checkpoint write failed`);
      const saved=win.localStorage.getItem('np_runSave_v5');
      assert(saved,`cycle ${cycle+1}: checkpoint missing`);
      const snapshot=JSON.parse(saved);
      assert.equal(snapshot.player.shipClass,shipClass,`cycle ${cycle+1}: checkpoint lost ship class`);
      checkpointBytes+=saved.length;
      qa.recordRunForTest({score:cycle+1,wave:cycle+1,kills:cycle*2,time:cycle*10,mode:'classic',difficulty:2,shipClass});
      win.backToMenu();
      clock.run(win,100,16);
      assert.equal(qa.getState(),'menu',`cycle ${cycle+1}: return-to-menu did not settle`);
      assert.equal(qa.getRunArchive().length,Math.min(cycle+1,5),`cycle ${cycle+1}: archive exceeded its top-five bound`);
    }
    const expectedClass=classes[(cycles-1)%classes.length];
    assert.equal(qa.getRunArchive()[0].score,cycles,'highest-scoring stress run should rank first');
    assert.equal(JSON.parse(win.localStorage.getItem('np_settings_v3')).shipClass,expectedClass,'last class choice should persist');
    // Let queued browser API promises settle while the JSDOM window is still live.
    await new Promise(resolve=>setTimeout(resolve,0));
    assert.deepEqual(boot.errs,[],'uncaught browser errors during stress cycles');
    const memory=process.memoryUsage();
    console.log(`STRESS OK — ${cycles} full run/checkpoint/menu cycles; ${classes.length} classes; `+
      `archive capped at ${qa.getRunArchive().length}; ${checkpointBytes} checkpoint bytes; `+
      `${boot.errs.length} runtime errors; heap ${Math.round(memory.heapUsed/1048576)} MB; `+
      `RSS ${Math.round(memory.rss/1048576)} MB.`);
  }finally{
    dom.window.close();
  }
}

main().catch(error=>{console.error('STRESS FAILED:',error.stack||error);process.exitCode=1;});
