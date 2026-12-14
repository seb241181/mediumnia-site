// Run with Chrome and puppeteer-core supplied by the browser test environment.
// No external requests and no payment credentials.
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { build } from 'vite'
import react from '@vitejs/plugin-react'
const puppeteer = createRequire(import.meta.url)('puppeteer-core')
const entry = 'src/components/rdv/RdvDepositCheckout.jsx'
const [bundle] = await build({
  configFile:false, logLevel:'error', plugins:[react(), {
    name:'rdv-checkout-fixture',
    transform(code,id) {
      if (!id.endsWith('/'+entry)) return
      return code + `
        import {createRoot} from 'react-dom/client'
        import {createElement} from 'react'
        import '../../index.css'
        createRoot(document.querySelector('main')).render(createElement(RdvDepositCheckout,{
          service:{price_cents:8000,reservation_payment_cents:2000,modality:['in-person']},
          selectedModality:'in-person',checkoutId:'qa',practitionerSlug:'qa',
          customer:{},dateStr:'2099-01-05',time:'11:00',onComplete:()=>window.done++
        }))`
    },
  }],
  build:{write:false,lib:{entry,name:'TestOnly',formats:['iife']}},
  define:{'process.env.NODE_ENV':'"production"'},
})
const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',args:['--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND']})
try {
  for (const mode of ['paypal_capture_uncertain','SDK disconnected','refused']) {
    const page = await browser.newPage()
    page.setDefaultTimeout(5000)
    await page.setViewport({width:390,height:844})
    await page.setContent(`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'"><main></main>`)
    await page.evaluate(()=>{
      window.done=0
      window.calls=[]
      window.fetch=async url=>{
        window.calls.push(url)
        if (url.endsWith('=config')) return Response.json({enabled:true,clientId:'mock'})
        if (url.endsWith('=create')) return Response.json({id:'QA'})
        if (url.endsWith('=capture')) return Response.json({error:'paypal_transaction_refused'},{status:402})
        if (url.includes('=status&')) return Response.json({bookingId:'QA-BOOKING'})
        return Response.json({})
      }
      window.paypal={FUNDING:{PAYPAL:'P',CARD:'C'},Buttons:cb=>({render:node=>{
        window.callbacks=cb
        node.innerHTML='<button data-qa>QA</button>'
      }})}
    })
    for (const file of bundle.output) {
      if (file.fileName.endsWith('.css')) await page.addStyleTag({content:file.source})
      if (file.type==='chunk') await page.addScriptTag({content:file.code})
    }
    await page.waitForSelector('#rdv-bank-transfer')
    await page.evaluate(()=>document.querySelectorAll('input[type=checkbox]').forEach(x=>x.click()))
    await page.waitForSelector('[data-qa]')
    const visible = () => page.evaluate(()=> [...document.querySelectorAll('[data-qa],#rdv-bank-transfer,[aria-controls="rdv-gift-code-panel"]')].filter(e=>e.getClientRects().length).length)
    assert.equal(await visible(),4)
    await page.evaluate(async code=>{
      const cb=window.callbacks
      const orderID=await cb.createOrder()
      if (code==='refused') return cb.onApprove({orderID},{})
      cb.onError(new Error(code))
      cb.onError(new Error(code))
      cb.onCancel()
      await cb.onApprove({orderID},{})
      await cb.createOrder().catch(()=>{})
    },mode)
    await page.waitForSelector('[role=alert]')
    if (mode==='refused') {
      assert.equal(await visible(),4)
      assert.match(await page.$eval('[role=alert]',e=>e.textContent),/refusé/)
    } else {
      assert.equal(await visible(),0)
      assert.ok(await page.evaluate(()=>[...document.querySelectorAll('input')].every(e=>e.matches(':disabled'))))
      assert.match(await page.$eval('[role=alert]',e=>e.textContent),/Ne repayez pas/)
      await page.waitForFunction(()=>window.done===1)
      const actions=await page.evaluate(()=>window.calls.map(url=>new URL(url,'https://example.invalid').searchParams.get('rdvDepositAction')).filter(a=>['create','capture','status'].includes(a)))
      assert.deepEqual(actions,['create','status'])
    }
    console.log(mode,'PASS')
    await page.close()
  }
} finally { await browser.close() }
