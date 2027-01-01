const DISCLAIMER = `<p><b>Disclaimer:</b> this is an unofficial community site. It is not affiliated with or endorsed by the Meshtastic project. You use any firmware at your own risk. LoRa radio is regulated, and frequency bands, power limits and licensing rules vary by country. Check the rules for your location before transmitting, for example in the <a href="https://meshtastic.org/docs/" rel="noopener">official Meshtastic documentation</a>. Holdline is a project proposal. It assumes that the state would supply the devices, but no authority has approved that.</p>`;

export default {
  ui: {
    brand: 'Holdline',
    nav: { crisis: '72 hours without power', home: 'Home', demo: 'Blackout demo', hardware: 'Hardware', firmware: 'Firmware', solar: 'Solar', lab: 'Lab', openhw: 'Open hardware', access: 'Accessibility', form: 'Form', faq: 'Q&A', security: 'Security', about: 'About' },
    up: 'see Meshtastic',
    copy: 'COPY', copied: 'COPIED',
    pinCols: ['Part', 'Signal', 'ESP32-S3 pin', 'What it does'],
    bomCols: ["Part", "Example", "Notes", "Where to buy"],
    shopNote: "The links open shop searches and are not recommendations. Check stock, price and that you are getting the 868 MHz version before ordering.",
    computeCols: ["Setup", "Hardware", "GPU / accelerator", "What it does", "Power"],
    board: {
      aria: "ESP32-S3-DevKitC-1 pin diagram with the GPIOs used by the e-paper display, the SX1262 radio, battery sensing and add-ons",
      sub: "DIY wiring · hover a group or a pin",
      v33: "3V3 → radio, e-paper",
      gnd: "GND (common)",
      groups: {
        epaper: ["E-paper display", "SPI + DC, RST, BUSY · GPIO2–7"],
        radio: ["SX1262 LoRa radio", "SPI + NRST, BUSY, DIO1 · GPIO8–14"],
        power: ["3.3 V supply", "from the LDO, never 5 V"],
        gnd: ["Ground", "shared by every module"],
        battery: ["Battery sense", "100k/100k divider · GPIO1"],
        addon: ["Accessibility add-ons", "I²C 17/18 · haptic 21 · band serial 15/16"],
        ui: ["BOOT button", "already on the board · GPIO0"],
      },
      note: "Pin order follows ESP32-S3-DevKitC-1 v1.1. Check the silkscreen of your board before soldering. The diagram is for people who build or repair their own node.",
    },
    demo: {
      translate: "Auto-translation", modes: ["None · original PL", "Recipients' languages", "All languages"],
      packets: "{n} B · {p} packets", autoTag: "auto",
      trNote: "Translated at the centre before sending, because nodes have no internet in a blackout.",
      nodeScreen: "Node screen", nodeLang: "Display language", nodeHint: "Hover over or tap a node to see its screen.",
      langNames: { cs: "Čeština", pl: "Polski", en: "English" }, nodeOff: "switched off",
      who: "Crisis centre · Cieszyn", outgoing: "Outgoing alert", fits: "{n} B · fits in one packet",
      channelLine: "Channel OLZA · AES-256 · EU868", preset: "Preset LongFast · hop limit",
      routeCell: "SMS / cell broadcast", routeMesh: "Meshtastic mesh",
      mapLabel: "Map of Cieszyn and Český Těšín with mesh radio nodes on both sides of the Olza river",
      riverLabel: "Olza · border",
      legend: ["household · got alert", "household · waiting", "high-site router", "cell tower", "village relay"],
      replay: "Replay story", resend: "Resend via mesh", hopLimit: "Hop limit", speed: "Speed", speeds: ["Slow", "Normal", "Fast"],
      restore: "Restore all nodes", hint: "Click a router or a named house to switch it off, then resend the alert.", base: "base station",
      statsLabel: "Delivery summary", stats: ["Cell network", "Households reached", "Max hops", "Transmissions", "Time to deliver"],
      nodes: { hq: "Crisis centre", hospital: "Hospital", roof: "Těšín roof" },
      tipHq: "Crisis centre: sends and routes (ROUTER, rooftop mast)", tipNode: "{name} ({c}) · {role} · click to switch off / on",
      router: "high-site router (ROUTER)", household: "household node (CLIENT_MUTE)", local: "village relay (local antenna, CLIENT)",
      pills: { waiting: "waiting", sending: "sending", failed: "failed", delivered: "{r}/{t} delivered" },
      phases: { normal: "GRID NORMAL", blackout: "BLACKOUT · BOTH BANKS", drained: "TOWER BATTERIES DRAINED", cell: "ALERT VIA CELL NETWORK", mesh: "MESHTASTIC · MANAGED FLOODING", done: "ALERT DELIVERED OVER MESH" },
      log: {
        grid: "Grid normal · 3 cell sites on mains power",
        meshReady: "Mesh: {r} high-site routers + {n} household nodes on battery/solar, channel OLZA",
        lost: "Grid power lost in Cieszyn and Český Těšín",
        battery: "Cell sites switched to backup batteries",
        depleted: "{t}: battery depleted, site offline",
        sms: "SMS / cell broadcast → operator gateways",
        noCell: "No cell site reachable · 0 residents alerted",
        switching: "Switching to the Meshtastic base station…",
        resend: "──── resend via mesh ────",
        translate: "Auto-translated {from} → {to}",
        tx: "TX alert id=0x4F1A · {b} B · {p} pkt · hop_limit={h} · ch OLZA",
        ack: "implicit ACK · heard {from} relay our packet",
        quiet: "{n}: heard {from} relay it first, stays quiet",
        rx: "{n} ({c}) rx hop {hop} · SNR {snr} dB · relay in {ms} ms",
        rxLimit: "{n} ({c}) rx hop {hop} · SNR {snr} dB · hop limit 0, not relayed",
        rxHomes: "{k} households heard {from} directly · hop {hop} · CLIENT_MUTE, no relay",
        all: "All {t} households reached · {tx} transmissions · {q} village relays stayed quiet",
        missed: "Not reached: {n} households · named: {list}", offCount: " ({n} switched off)",
        tip: "Tip: switch the router back on or add a second high site covering the same streets, then resend the alert.",
      },
    },
    verify: {
      waiting: 'waiting for files: {n}/3',
      hash: 'SHA-512 of firmware matches manifest', noHash: 'The manifest has no SHA-512. Releases up to 0.0.4-dev cannot be verified here.', sig: 'Signature', sigOk: 'valid for publisher key', sigBad: 'INVALID or missing',
      fp: 'Publisher key fingerprint', meta: 'Release', error: 'Could not verify',
      pass: 'PASS · authentic release', fail: 'FAIL · do not flash', test: 'TEST · authentic, do not deploy',
      testNote: 'This project really did publish this file, but it is only a test build. Test firmware trusts the development key, which is public, so anyone can sign a false alert for it. Do not put it on a node for a household.',
      compare: 'Compare the key fingerprints above with the ones published elsewhere, in the GitHub README or on a printed card. If they differ, do not trust a PASS.',
    },
    releases: { testOnly: '<b>Only test releases so far.</b> They have not been tried on hardware and are not for deployment.', board: 'Board', commit: 'Upstream commit', built: 'Built at', algs: 'Signature algs', file: 'File', size: 'Size', verify: 'Verify this release', none: 'No releases yet.', noHash: 'none, older release' },
    ask: { place: { cz: ['Region (kraj)', 'District (okres)', 'Municipality (obec)'], pl: ['Voivodeship (województwo)', 'County (powiat)', 'Municipality (gmina)'], pick: 'Choose…', failed: 'The list of municipalities could not be loaded. Reload the page or choose a general question.' }, tooShort: 'Please write a bit more, at least 10 characters.', opened: 'A GitHub form opened in a new tab. Submit it there. Once approved, your question will be translated and appear in the channel below.' },
    channel: { answered: 'answered', pending: 'waiting for answer', authority: 'Answer', translatedFrom: 'translated from', empty: 'No questions yet.' },
    footer: DISCLAIMER + '<p><a href="#/crisis">72 hours without power: what to do in a blackout</a></p>' + `<p class="stamp">This site uses no cookies or tracking and loads nothing from third parties. It verifies firmware in your own browser. The <a href="{{REPO}}">source is on GitHub</a>, with hardware under CERN-OHL-S-2.0 and firmware under GPL-3.0.</p>`,
  },

  pages: {
    crisis: `
<h1>72 hours without power: what to do in a blackout</h1>
<p class="lede">A large power outage can also stop water, heating, mobile phones and the internet. The Czech Ministry of the Interior advises households to be ready for the first three days. The overview below is based on its <a href="https://www.72h.gov.cz/en" rel="noopener">72 hours</a> handbook.</p>
<div class="callout bad"><p><b>Is someone's life or health at risk? Call 112 now.</b> The 72-hour rule only applies when nobody is in immediate danger.</p></div>

<h2 id="supplies">What to prepare for 72 hours</h2>
<ul>
  <li><b>Drinking water:</b> 2 litres per adult per day, so 6 litres for three days. With cooking and hygiene, count on 10 to 15 litres a day.</li>
  <li><b>Food</b> you don't have to cook or heat.</li>
  <li><b>A battery radio</b>, spare batteries and a charged power bank.</li>
  <li><b>Cash</b> in coins and small notes. Cards and cash machines will not work.</li>
  <li><b>Warm clothes and blankets</b> for everyone at home.</li>
  <li><b>Important phone numbers</b> written on paper.</li>
</ul>

<h2 id="outage">What to do when the power goes out</h2>
<ol>
  <li>Check your fuses and see whether the neighbours have light.</li>
  <li>Disconnect appliances, most easily with the main breaker.</li>
  <li>Turn on a battery radio and listen for the municipal loudspeakers.</li>
  <li>Call only if you must. An overloaded network slows down rescuers too.</li>
  <li>Keep the heat in one room and close the doors to the others.</li>
  <li>Stay away from fallen power lines. Report them to the municipality or the electricity supplier.</li>
  <li>When power returns, check the stove, other appliances and the food in your fridge and freezer.</li>
</ol>

<h2 id="communication">How to get information without internet or mobile signal</h2>
<p>Cell towers have limited backup batteries. If the power is out over a large area, calls and data can fail after a while. What remains is battery radio, municipal loudspeakers, sirens and the official notice board.</p>
<p><a href="#/home">Holdline</a> is meant for this situation. It is a proposed radio network in which each home has a small solar node with a screen. Municipal crisis management sends a message, such as where the water tanker is, and the nodes pass it on without mains power, a mobile operator or the internet. The <a href="#/demo">blackout simulation</a> shows how it works.</p>
<div class="callout"><p>Holdline is an independent project proposal. It is not part of the 72 hours campaign, no authority has approved it, and it does not replace supplies or a radio.</p></div>

<h2 id="questions">Common questions</h2>
<details class="qa" open><summary>What is the Czech 72 hours handbook?</summary><div><p>A handbook from the Czech Ministry of the Interior on getting through the first three days of a crisis at home, such as a power or water outage. You can get it at <a href="https://www.72h.gov.cz/en/download" rel="noopener">72h.gov.cz</a>.</p></div></details>
<details class="qa"><summary>How much water do I need for 72 hours?</summary><div><p>For drinking, 6 litres per adult, or 2 litres a day. Including cooking and hygiene, it comes to 30 to 45 litres per person for three days.</p></div></details>
<details class="qa"><summary>Do mobile phones and the internet work in a blackout?</summary><div><p>Perhaps at first, but don't rely on it. Cell towers have limited backup batteries and can stop working when a large area loses power.</p></div></details>
<details class="qa"><summary>How can a municipality alert people without power or internet?</summary><div><p>With loudspeakers and sirens, if they have backup power, and with radio broadcasts. Another option is a LoRa radio network with its own solar power, which is what Holdline proposes. It also delivers text that people can read again later.</p></div></details>

<h2 id="sources">Sources</h2>
<p>Czech Ministry of the Interior: <a href="https://www.72h.gov.cz/en/72-hours" rel="noopener">why 72 hours</a>, <a href="https://www.72h.gov.cz/en/water" rel="noopener">water</a>, <a href="https://www.72h.gov.cz/en/power-outage" rel="noopener">during a power outage</a>, <a href="https://www.72h.gov.cz/en/information-and-communication" rel="noopener">information and communication</a>. Checked on 24 December 2026 against the Czech version. If the advice differs, follow the ministry's website.</p>
`,
    about: `
<h1>About Holdline</h1>

<h2>Who is behind Holdline</h2>
<div class="founder">
  <img src="/founder.jpg" alt="Matej Petrík" width="480" height="600" loading="lazy">
  <div>
    <p><b>Matej Petrík</b>, Founder</p>
    <p>He has been interested in technology since childhood, and the war in Ukraine drew him to security. Holdline brings the two together.</p>
    <p>He is a student of area studies at the Faculty of Social Sciences, Charles University, and also studies security policy at CEVRO in Prague. At the Office of the Government of the Czech Republic, he worked on the security agenda for the Minister for European Affairs. He holds a Czech §&nbsp;6 electrotechnical qualification.</p>
    <p>He is an alumnus of the YPALA and Nexteria programmes, has organised public debates on security and took part in the Svět 2.0 programme.</p>
    <p>Holdline started at a hackathon at the Cross-Border Dialogue in Český Těšín, led by the <a href="https://www.informedsociety.cz/" rel="noopener">Centre for an Informed Society</a> (Centrum pro informovanou společnost), and Matej has kept developing it since. It should let households in a municipality receive warnings and reach crisis management even when power, the mobile network and the internet are down.</p>
    <p><b>Contact:</b> <a href="mailto:founder@holdline.cz">founder@holdline.cz</a> · <a href="https://www.linkedin.com/in/matejpetrik" rel="noopener">LinkedIn</a> · <a href="https://threema.id/NU8HBND2" rel="noopener">Threema</a></p>
  </div>
</div>`,

    home: `
<section class="hero">
  <div>
    <p class="eyebrow">open hardware · off-grid · ESP32-S3 + E-Ink</p>
    <h1>A solar-powered mesh node you can build at home</h1>
    <p class="lede">When power, the mobile network and the internet are down, a small node with an E-Ink screen shows a household the warnings from crisis management. The nodes pass messages to each other over LoRa radio and run <a href="https://meshtastic.org" rel="noopener">Meshtastic</a> firmware. Under the proposal, households would get them from the state already assembled. The schematics are open, so anyone can also build their own. Add-ons such as a Braille keyboard and a haptic band are designed for deaf, blind and deafblind people. You can check in your browser that the firmware is genuine before you flash it.</p>
    <div class="cta">
      <a class="btn primary" href="#/demo">See it work in a blackout →</a>
      <a class="btn" href="#/hardware#pins">Build your own node</a>
      <a class="btn" href="#/faq">Questions and answers</a>
      <a class="btn" href="#/access">Accessibility</a>
    </div>
  </div>
  {{DEVICE}}
</section>

<div class="grid">
  <div class="card"><div class="feature-icon">⌁</div><span class="num">01</span><h3>Messages without internet</h3><p>Nodes form a LoRa mesh and hand each message on to the next one. They need no internet, SIM cards or mobile network. The supported boards are on the <a href="#/hardware#boards">Hardware</a> page.</p></div>
  <div class="card"><div class="feature-icon">▤</div><span class="num">02</span><h3>Low-power E-Ink display</h3><p>E-Ink holds the last image without power, so you can still read the message after the battery runs out. The pinout is on the <a href="#/hardware#pins">Hardware</a> page.</p></div>
  <div class="card"><div class="feature-icon">✓</div><span class="num">03</span><h3>Verifiable firmware</h3><p>Every release has a manifest with SHA-512 hashes, signed with post-quantum ML-DSA-65 (FIPS 204) and with Ed25519. A valid signature proves that the file comes from the publisher. It does not mean that any authority has approved it.</p></div>
  <a class="card" href="#/solar"><div class="feature-icon">☀</div><span class="num">04</span><h3>Runs on sunlight</h3><p>A 2–6 W panel and one 18650 cell keep a node running through nights and cloudy days. →</p></a>
  <a class="card" href="#/hardware#pins"><div class="feature-icon">⚒</div><span class="num">05</span><h3>Ready-made or self-built</h3><p>In the proposed model the node arrives assembled, and you only plug in the solar panel and mount it. Schematics, pinout and parts list are public for anyone who wants to build one. →</p></a>
  <a class="card" href="#/access"><div class="feature-icon">⠿</div><span class="num">06</span><h3>Add-ons for deaf and blind people</h3><p>Add-ons such as a Braille keyboard and a haptic band are designed for the node. They are open source too, so you can build them yourself. →</p></a>
</div>

<div class="cta"><a class="btn accent" href="#/firmware#verify">Verify a firmware file</a><a class="btn" href="#/firmware#build">Build the firmware yourself</a><a class="btn" href="#/solar#lab">Airtime and solar calculators →</a></div>

<div class="two">
  <div>
    <h2>Checking the firmware</h2>
    <p>The <a href="#/firmware#verify">Firmware page</a> calculates the SHA-512 hash of your <code>.bin</code>, compares it with the manifest and checks the ML-DSA-65 and Ed25519 signatures with the publisher's public key. All of it happens in your browser. Then compare the key fingerprint it shows with the one in the GitHub repository or on a printed card. The <a href="#/security">Security page</a> has the details.</p>
    <p>Holdline firmware is Meshtastic with our own module and changes. The <a href="#/firmware#flash">Firmware</a> page shows how to build it and flash a board, and the <a href="{{REPO}}/blob/main/firmware/README.md" rel="noopener">Holdline repository</a> has the details.</p>
  </div>
  <div>
    <h2>Questions and answers</h2>
    <p>You can ask in English, Czech or Polish. An approved question is translated automatically into all three languages and published with its answer in the read-only channel. In a real deployment the municipality's crisis centre would answer. No municipality has joined yet, so for now the project's maintainer does.</p>
    <p>Users cannot message each other on this site, so the channel holds only questions and answers. <a href="#/faq#ask">Ask a question →</a></p>
  </div>
</div>`,


    demo: `
<p class="eyebrow">simulation · Cieszyn (PL) / Český Těšín (CZ)</p>
<h1>Blackout on the Olza</h1>
<p class="lede">The power is out on both banks of the river. Cell towers last a few hours on battery, then go silent. A crisis centre in Cieszyn needs to tell about 300 households in both countries where to find water and charging. The simulation shows the alert failing over the phone network and then reaching every home over the mesh, from the crisis centre's rooftop mast, a tall roof in Český Těšín and a water tower in Mnisztwo.</p>
<div id="sim"></div>

<div class="two">
  <div class="card"><h2>Why the phones go quiet</h2>
    <p>A cell tower needs grid power and a working link to the core network. Most have batteries for a few hours. In a long regional blackout they drop out one by one, and SMS and cell broadcast then have no way through.</p>
    <p>The border adds another problem. Each country sends warnings through its own operators, so a resident of Český Těšín with a Czech SIM may never get an alert from a Polish authority a few hundred metres away across the bridge.</p></div>
  <div class="card"><h2>Why the mesh keeps working</h2>
    <p>Meshtastic nodes are small LoRa radios that use very little power. One 18650 cell and a palm-sized <a href="#/solar">solar panel</a> keep one running for days. They need no tower, SIM or operator, and the E-Ink screen shows the alert even without a phone.</p>
    <p>Poland and Czechia use the same licence-free EU868 band, so nodes on both banks can share one channel.</p></div>
</div>

<h2>How a message spreads</h2>
<ol class="steps">
  <li><h3>The centre sends and relays</h3><p>The crisis centre's node sits on a tall mast on its roof and works as a router. It transmits the alert with a hop limit (3 by default) and also relays traffic for the area. Every node in range hears it at the same moment. In town the range is typically 1–5 km, from a high point much more, and with a clear line of sight Meshtastic links have covered over 300 km. In the simulation the centre alone reaches 291 of 314 homes directly.</p></li>
  <li><h3>High sites fill the gaps</h3><p>Two more routers, on the Těšín roof and the Mnisztwo water tower, rebroadcast the packet once. They cover the streets the centre's antenna can't see, such as Mosty and Koňákov. Most homes get the alert in one or two hops, whether the town has 30 homes or 3,000.</p></li>
  <li><h3>Households don't relay, village relays do</h3><p>Ordinary household nodes in the simulation have the <code>CLIENT_MUTE</code> role: they receive and show the alert but don't rebroadcast it. If hundreds of homes repeated every packet, they would fill the shared channel. Villages at the edge have one house with a local antenna in the regular <code>CLIENT</code> role (triangles on the map). It waits a moment and relays the alert unless it hears that a router or a neighbour already has.</p></li>
  <li><h3>Duplicates are dropped</h3><p>Every packet has an ID. A node that has already seen it drops the copy, so a home in range of both the centre and a router shows the alert only once. The hop limit (7 at most) caps how many times a packet is relayed. It has nothing to do with the number of houses.</p></li>
  <li><h3>The centre knows the alert got out</h3><p>When it hears its own packet being relayed, it counts that as an implicit acknowledgement.</p></li>
  <li><h3>When one site fails</h3><p>Switch off the Těšín roof and resend the alert. It still reaches Mosty and Koňákov, hop by hop through the village relays in Stanislavice and Koňákov. Switch off Stanislavice too and the chain breaks: 19 homes miss the alert. With the roof off, set the hop limit to 1 and the houses around Koňákov miss it as well. In a real municipality every street should sit inside at least two circles. The centre needs backup power of its own, because if it goes down, nothing is sent.</p></li>
  <li><h3>Display language</h3><p>Each node has its own display language: Czech, Polish or English. Hover over a node in the simulation to change it. The crisis centre writes the alert once and chooses whether to send only the original, automatic translations into the recipients' languages, or all languages. Translation happens at the centre before sending, because nodes have no internet in a blackout. If a node's language was not sent, the node shows the original. Each language adds bytes, and past 233 B the alert is split into several packets.</p></li>
</ol>

<h2>Cell network and mesh in a blackout</h2>
<div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Cell network</th><th>Meshtastic mesh</th></tr></thead><tbody>
<tr><td>Needs grid power</td><td>Yes, batteries last hours</td><td>No, battery and solar last days</td></tr>
<tr><td>Central point of failure</td><td>Towers, backhaul, core network</td><td>Only the crisis centre, if every street is covered by two high sites</td></tr>
<tr><td>Across the PL–CZ border</td><td>Separate operators and alert systems</td><td>One shared channel on both banks</td></tr>
<tr><td>Capacity</td><td>Voice, data, video</td><td>Short text only, about 200 bytes per message, shared airtime</td></tr>
<tr><td>Preparation</td><td>Almost everyone already carries a phone</td><td>Nodes must be placed, charged and on the channel before the blackout, which is why households would get them <a href="#/hardware#pins">already assembled</a></td></tr>
</tbody></table></div>
<p class="small">The mesh does not replace sirens, radio broadcasts or door-to-door teams. It is an extra channel for when the others are down. Deaf and deafblind residents would get the same alert as vibration through the <a href="#/access">haptic band</a>. The simulation simplifies range and timing and ignores terrain and packet collisions. Node locations are illustrative.</p>`,
    hardware: `
<p class="eyebrow">open hardware</p>
<h1>Hardware: a ready-made node or your own build</h1>
<p class="lede">In the proposed model, every household would receive a node from the state, assembled, flashed and tested, with nothing to solder. Holdline is still a prototype and no nodes are being delivered. The schematics, pinout and parts list are public so that anyone can build, repair or improve a node at home.</p>
<div class="toc"><a href="#/hardware#box">What's in the box</a><a href="#/hardware#paths">Three ways to get a node</a><a href="#/hardware#boards">Candidate boards</a><a href="#/hardware#heltec-pins">Heltec pinout</a><a href="#/hardware#pins">DIY build pinout</a><a href="#/hardware#bom">Parts and where to buy</a><a href="#/hardware#connect">Connect a self-built node</a><a href="#/hardware#sign">Sign language: parts</a></div>

<h2 id="box">What would arrive in the box</h2>
<div class="two">
  <div>
    <ul>
      <li>The assembled node in an IP65 case: board, LoRa radio, E-Ink screen, battery, charger and regulator. Everything is wired and soldered, <a href="#/firmware#verify">verified firmware</a> is flashed, and region <code>EU_868</code> and the network channel are set.</li>
      <li>An antenna with a screw-on SMA connector.</li>
      <li>A solar panel with a plug that can't go in the wrong way round.</li>
      <li>A mounting bracket and a printed quick guide, in Braille or large print on request.</li>
    </ul>
  </div>
  <ol class="steps">
    <li><h3>Screw on the antenna</h3><p>Always first, before the node gets power.</p></li>
    <li><h3>Plug in the solar panel</h3><p>There is nothing else to connect, and you don't need tools.</p></li>
    <li><h3>Mount it high, panel facing south</h3><p>On a window sill, balcony or roof. Height matters most.</p></li>
    <li><h3>Look at the screen</h3><p>It shows “No current messages.” or the latest alert.</p></li>
  </ol>
</div>

<h2 id="paths">Three ways to get a node</h2>
<div class="grid">
  <div class="card"><span class="num">A · DEFAULT</span><h3>Assembled node</h3><p>In the proposed model every registered address would get one, with no soldering. The network operator would publish delivery dates in the <a href="#/faq#channel">read-only channel</a>.</p></div>
  <a class="card" href="#/hardware#pins"><span class="num">B · OPTIONAL</span><h3>Your own build</h3><p>The pinout, the parts list and the steps to connect it are below. →</p></a>
  <a class="card" href="#/access"><span class="num">C</span><h3>Deaf, blind or deafblind</h3><p>An assembled node with the add-ons you need. When registering, you could also ask for delivery and set-up by a technician. →</p></a>
</div>

<h2 id="boards">ESP32-S3 boards with E-Ink displays</h2>
<p>The node is designed around an ESP32-S3 board with an E-Ink (e-paper) display, which shows messages and telemetry on almost no power. If you want to wire everything yourself, see the <a href="#/hardware#pins">DIY build</a>.</p>
<div class="callout warn"><p>We build Holdline firmware only for the boards in the table, and it has not run on hardware yet. Buy version V1.1 or newer of the Heltec Wireless Paper. The older V1.0 has a different display, which the firmware does not support. Choose the board and the antenna for the 868 MHz band.</p></div>

<h3>Candidate boards</h3>
<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Board</th><th>Env hint</th><th>Display</th><th>LoRa radio</th><th>Status</th></tr></thead><tbody>
<tr><td><b>Heltec Wireless Paper</b></td><td><code>heltec-wireless-paper</code></td><td>2.13″</td><td>SX1262</td><td>candidate · reference board for this site</td></tr>
<tr><td><b>Heltec Vision Master E213</b></td><td><code>heltec-vision-master-e213</code></td><td>2.13″</td><td>SX1262</td><td>candidate</td></tr>
<tr><td><b>Heltec Vision Master E290</b></td><td><code>heltec-vision-master-e290</code></td><td>2.9″</td><td>SX1262</td><td>candidate</td></tr>
<tr><td><b>DIY: ESP32-S3-DevKitC-1 + SX1262 + e-paper</b></td><td><code>diy-s3-eink</code></td><td>2.13″ SPI</td><td>SX1262 module</td><td>open hardware · <a href="#/hardware#pins">build guide</a></td></tr>
</tbody></table></div>

<h3 id="heltec-pins">Heltec Wireless Paper: pinout</h3>
<p>Everything is already wired on the board. The table helps with debugging, connecting add-ons and reading the variant file. Source: <code>variants/esp32s3/heltec_wireless_paper/variant.h</code> ({{UP}}).</p>
{{PINS_HELTEC}}
<p class="small">Which GPIOs stay free for add-ons (Braille keyboard, haptic band) depends on the board revision. Check the header labels on your board and the variant file before connecting anything.</p>

<h3>How to check a board</h3>
<ol>
  <li>In the Holdline repository, open <a href="{{REPO}}/blob/main/firmware/household/platformio/holdline.ini" rel="noopener"><code>holdline.ini</code></a> and find the <code>[env:holdline-…]</code> section for your board.</li>
  <li>Check the display and the pins. The DIY board is defined in <a href="{{REPO}}/tree/main/firmware/household/variants/diy_s3_eink" rel="noopener"><code>firmware/household/variants/diy_s3_eink</code></a>. The Heltec boards come from Meshtastic, in the version written in <a href="{{REPO}}/blob/main/firmware/household/UPSTREAM" rel="noopener"><code>UPSTREAM</code></a>.</li>
  <li>Compare them with the labels on your board and with the <a href="https://meshtastic.org/docs/hardware/devices/" rel="noopener">device pages in the Meshtastic docs</a>.</li>
</ol>

<h2 id="pins">DIY build pinout (ESP32-S3-DevKitC-1)</h2>
<p>You only need the pinout if you build or repair a node yourself. Delivered nodes would be wired the same way.</p>
<p>The table shows how to connect an SX1262 module and an SPI e-paper module to the ESP32-S3-DevKitC-1. GPIO numbers match the Heltec Wireless Paper. The firmware definition is in the repository in <a href="{{REPO}}/blob/main/firmware/household/variants/diy_s3_eink/variant.h" rel="noopener"><code>firmware/household/variants/diy_s3_eink/variant.h</code></a> and expects a 2.13″ display (250 × 122, SSD1680 controller).</p>
{{BOARD}}
{{PINS_DIY}}
<div class="callout warn"><p><b>Before you power up,</b> attach the antenna. Run the radio and the display on <b>3.3 V</b>, never 5 V. Check that all modules share GND. Don't feed the 3V3 pin from the regulator while USB is plugged in, unless your board has protection. Disconnect the battery when flashing.</p></div>
<p>Power wiring: <a href="#/solar#power">Solar → power chain</a>.</p>

<h2 id="bom">Parts and where to buy</h2>
{{BOM}}
<p>The design files are in <code>hardware/</code> in the <a href="{{REPO}}">repository</a>, and the board definition for the firmware is in <code>firmware/household/variants/diy_s3_eink/</code>. The hardware licence is CERN-OHL-S-2.0 and the firmware is GPL-3.0, like Meshtastic. Add-on parts: <a href="#/access#build">Accessibility → your own build</a>.</p>

<h2 id="sign">Sign-language screen: parts and where to buy</h2>
<p>For Deaf people whose first language is a sign language, the hub is meant to show messages in sign language. It runs on the same NVIDIA Jetson Orin Nano as the live captions, so a listening hub only needs a screen, a battery and a button added. The system is normally off. When a message arrives, the band vibrates so that you know to switch it on. Details: <a href="#/access#sign">Accessibility → messages in sign language</a>.</p>
{{BOM_SIGN}}
<p class="small">In the proposed model, everyone who needs a sign-language screen would get one from the state, assembled and set up.</p>

<h2 id="connect">Connect a self-built node</h2>
<p class="small">These steps are for nodes you built yourself. Delivered nodes would already be configured.</p>
<ol class="steps">
  <li><h3>Flash Holdline firmware</h3><p>The steps are on the <a href="#/firmware#flash">Firmware</a> page. The EU 868 MHz band, which covers both Czechia and Poland, is fixed in it.</p></li>
  <li><h3>Check that the node runs</h3><p>The screen shows “Unit is not activated”. You change the language with the button on the node or in the <a href="{{REPO}}/releases" rel="noopener">Holdline app</a>, which connects to it over Bluetooth.</p></li>
  <li><h3>The crisis centre activates the node</h3><p>It loads the channel and the network keys over a cable. Until then the node transmits nothing and shows no alerts. No centre is running yet, because Holdline is still a proposal.</p></li>
</ol>`,

    firmware: `
<p class="eyebrow">firmware</p>
<h1>Firmware: download, verify or build it yourself</h1>
<p class="lede">Download the files for your board and check that nobody has changed them. If you don't want to trust a prebuilt binary, build the firmware from source with the steps below.</p>
<div class="toc"><a href="#/firmware#releases">Download firmware</a><a href="#/firmware#verify">Verify a firmware file</a><a href="#/firmware#flash">First flash by cable</a><a href="#/firmware#build">Build it yourself</a></div>

<h2 id="releases">Download</h2>
<p>Pick your board and download a firmware image, <code>manifest.json</code> and <code>manifest.sig</code>. Then <a href="#/firmware#verify">verify them below</a>.</p>
<ul>
  <li><code>firmware.bin</code> is the update for a node that already runs Holdline.</li>
  <li><code>firmware.factory.bin</code> is the complete image for the <a href="#/firmware#flash">first flash</a> of a new board. Releases up to 0.0.4-dev do not have it.</li>
</ul>
<div id="rel-list"><p>…</p></div>

<h2 id="verify">Verify a firmware file</h2>
<p>Drop the three release files here. The check runs in your browser with WebCrypto and a bundled post-quantum library. No file is uploaded anywhere.</p>
<p>Releases are signed with ML-DSA-65 (FIPS 204), a post-quantum algorithm standardised by NIST, and with Ed25519 as a hybrid fallback. A valid signature means that the release comes from the publisher of this site. It does <b>not</b> mean that a government or any other authority has approved it.</p>
<div class="drops">
  <label class="drop" data-kind="bin"><b>firmware.bin</b><span class="small">or firmware.factory.bin</span><span class="fname">drop file or click</span><input type="file" accept=".bin,application/octet-stream"></label>
  <label class="drop" data-kind="manifest"><b>manifest.json</b><span class="small">lists the file hash</span><span class="fname">drop file or click</span><input type="file" accept=".json,application/json"></label>
  <label class="drop" data-kind="sig"><b>manifest.sig</b><span class="small">{ "ML-DSA-65": "…", "Ed25519": "…" }</span><span class="fname">drop file or click</span><input type="file"></label>
</div>
<div class="cta" style="margin-top:0"><button class="btn" id="v-try" type="button">Try with the newest release</button><button class="btn" id="v-reset" type="button">Reset</button><span class="small" id="v-status" style="align-self:center">waiting for files: 0/3</span></div>
<div id="v-result" aria-live="polite"></div>

<h2 id="flash">First flash by cable</h2>
<p>The first time, a new board gets its firmware over USB, as a complete image that ends in <code>.factory.bin</code>. With <code>firmware.bin</code> alone an empty board does not start.</p>
<ol class="steps">
  <li><h3>Download and verify the image for your board</h3><p>Open your board in the <a href="#/firmware#releases">list of releases</a>, download <code>firmware.factory.bin</code>, <code>manifest.json</code> and <code>manifest.sig</code>, and <a href="#/firmware#verify">verify them</a>. Releases up to 0.0.4-dev do not have this image. For those, <a href="#/firmware#build">build it yourself</a>.</p></li>
  <li><h3>Connect the antenna and USB</h3><p><b>The antenna goes on first.</b> Transmitting without it can destroy the radio. Disconnect the battery while you flash. On the ESP32-S3-DevKitC-1, use the port labelled UART.</p></li>
  <li><h3>Write the image to address 0x0</h3><p>The easiest way is the <a href="https://espressif.github.io/esptool-js/" rel="noopener">web tool from Espressif</a>, the maker of the chip. Open it in Chrome or Edge, choose the file and enter <code>0x0</code> as the address.</p><p>On the command line, use <a href="https://docs.espressif.com/projects/esptool/en/latest/esp32s3/installation.html" rel="noopener">esptool</a> in the folder with the image:</p><pre><code>esptool --chip esp32s3 write-flash 0x0 firmware.factory.bin</code></pre><p>If the tool cannot connect to the board, hold the BOOT button (PRG on Heltec boards) and press RST briefly.</p></li>
  <li><h3>Look at the screen</h3><p>After the restart it shows “Unit is not activated”. <a href="#/hardware#connect">Connect a self-built node</a> says what comes next.</p></li>
</ol>

<h2 id="build">Build it yourself</h2>
<p>Building from source is the strongest form of verification, because you compile the exact commit and don't have to trust a prebuilt binary. Holdline firmware is a fixed version of Meshtastic with our own module and changes. The script downloads the Meshtastic source by itself. Plain Meshtastic does not show Holdline alerts.</p>
<ol class="steps">
  <li><h3>Prepare your computer</h3><p>You need Linux, macOS or WSL on Windows, and on it git, Node.js 20 or newer and Python 3.10 to 3.14. On Ubuntu, install the <code>python3-venv</code> package as well.</p></li>
  <li><h3>Choose a folder</h3><p>Its path must not contain a space, otherwise the build fails.</p><p>To compare the result with a release at the top, you need Linux and the same folders that GitHub’s server uses, because the paths affect the file. This prepares them:</p><pre><code>sudo mkdir -p /home/runner/work/Holdline
sudo chown -R "$USER" /home/runner
cd /home/runner/work/Holdline
export PLATFORMIO_CORE_DIR=/home/runner/.platformio</code></pre></li>
  <li><h3>Clone the Holdline repository</h3><p>Set <code>version</code> to the version you want to build. It is in the list of releases at the top.</p><pre><code>version=0.0.5-dev
git clone https://github.com/MatejPetrik007/Holdline.git
cd Holdline
git checkout "firmware-v$version"</code></pre></li>
  <li><h3>Install the tools</h3><p>PlatformIO and its packages have fixed versions, so that the result always comes out the same.</p><pre><code>python3 -m venv build/venv
source build/venv/bin/activate
PIP_CONSTRAINT=firmware/household/constraints-build.txt pip install -r firmware/household/requirements-build.txt</code></pre></li>
  <li><h3>Build the firmware</h3><p>For another board, write <code>heltec-vision-master-e213</code>, <code>heltec-vision-master-e290</code> or <code>diy-s3-eink</code>. The first build takes about 10 to 20 minutes and needs 8 GB of disk space.</p><pre><code>HOLDLINE_VERSION="$version" firmware/household/build.sh heltec-wireless-paper</code></pre></li>
  <li><h3>Compare the hash</h3><p>Calculate the SHA-512 hash of <code>firmware.bin</code>. In the folders from step 2 it should be the same as for that release at the top.</p><pre><code>sha512sum build/out/heltec-wireless-paper/firmware.bin</code></pre></li>
  <li><h3>Flash it</h3><p>For a new board, <code>build/out/heltec-wireless-paper/</code> has the file <code>firmware.factory.bin</code>. Continue as with the <a href="#/firmware#flash">first flash by cable</a>.</p></li>
</ol>
<p>Details and the tests without hardware are in <a href="{{REPO}}/blob/main/firmware/README.md" rel="noopener">firmware/README.md</a> in the Holdline repository. Holdline is built on <a href="https://github.com/meshtastic/firmware" rel="noopener">Meshtastic</a>.</p>`,

    solar: `
<p class="eyebrow">off-grid power</p>
<h1>Solar power for the node</h1>
<p class="lede">A node needs very little energy. Today's monocrystalline panels are cheap and efficient and still give useful power under clouds, so a small panel and one Li-ion cell keep a node running day and night with no grid connection.</p>

<div class="grid">
  <div class="card"><div class="feature-icon">⚡</div><h3>Consumption</h3><p>A node with an ESP32-S3 and an SX1262 mostly sleeps or listens, and E-Ink draws power only while the image changes. The average is usually a few tens of milliamps, often less with power saving on.</p></div>
  <div class="card"><div class="feature-icon">☀</div><h3>Panel</h3><p>Monocrystalline panels convert around 20 % of sunlight. A palm-sized 2 W panel produces more energy on an average day than a node uses.</p></div>
  <div class="card"><div class="feature-icon">🔋</div><h3>Battery</h3><p>One 18650 cell (≈ 11 Wh) covers several days without sun. Add a second cell in parallel for winter or for router nodes.</p></div>
</div>

<h2>Estimate from the datasheet</h2>
<div class="math">Node average: 30 mA × 3.7 V ≈ 0.11 W → ≈ 2.7 Wh per day<br>
Battery: 1 × 18650, 3000 mAh × 3.7 V ≈ 11 Wh → ≈ 4 days without any sun<br>
Summer, 2 W panel: 2 W × 3 sun-hours × 0.7 losses ≈ 4.2 Wh per day ✓<br>
Central-European winter (≈ 1 sun-hour): use a 5–6 W panel and 2 cells ✓</div>
<div class="callout"><p>For your own setup, use the <a href="#/solar#solar-lab">solar calculator</a>. Enter the panel power, battery capacity and current draw to get the battery life for any month and a simulation of two weeks of weather.</p></div>
<p class="small">Cell capacity and panel power are rated values. Average draw and sun-hours are estimates and were not measured on a specific board. Real draw depends on role (client or router), screen refreshes, Bluetooth, GPS and transmit power, so measure it with a USB power meter before you size the system.</p>

<h2 id="power">Power chain</h2>
{{POWER_CHAIN}}
<p>Full wiring with pin numbers: <a href="#/hardware#pins">Hardware → DIY build pinout</a>.</p>

<h2>Installation tips</h2>
<ul>
  <li>Point the panel south (in the northern hemisphere) and tilt it about 45–60° for winter. Snow slides off a steeper panel more easily.</li>
  <li><b>Li-ion cells must not be charged below 0 °C.</b> For frost, use a charger with a temperature cutoff that stops charging in time. LiFePO4 cells do not help. They must not be charged below zero either, and the firmware is not made for their voltage.</li>
  <li>Use a waterproof IP65 box with a breathable vent and mount the outdoor antenna as high as possible. Height matters more than power.</li>
  <li>There is no power saving to turn on. Once a node is activated, Holdline firmware sleeps between messages by itself.</li>
</ul>`,


    access: `
<p class="eyebrow">accessibility</p>
<h1>Messages for deaf, blind and deafblind people</h1>
<p class="lede">In the proposed model the state would supply deaf, blind and deafblind people with a node that is assembled, set up and tested, together with the add-ons they need. A technician would help with set-up on request. The haptic band and the sign-language screen are reference designs for now.</p>
<div class="toc"><a href="#/access#who">Who would get what</a><a href="#/access#deafblind">How it works for deafblind people</a><a href="#/access#build">Haptic band Pro: your own build</a><a href="#/access#sign">Messages in sign language</a><a href="#/access#compute">Which computer or GPU</a><a href="#/form#adapted">Registration</a></div>

<h2 id="who">Who would get what</h2>
<div class="grid">
  <div class="card"><div class="feature-icon">⠿</div><h3>Blind or partially sighted</h3>
    <ul><li>A Braille keyboard (6- or 8-dot, chorded) that types straight into the node.</li><li>Your phone's screen reader reads the messages in the Holdline app aloud.</li><li>Tactile markings on the case and buttons, and a quick guide in Braille and as audio.</li></ul>
    <p class="small">Delivery by courier, or by a technician if needed.</p></div>
  <div class="card"><div class="feature-icon">≋</div><h3>Deaf or hard of hearing</h3>
    <ul><li>Haptic band Pro with 8 motors around the wrist.</li><li>The band itself recognises important sounds (siren, smoke alarm, doorbell, knock, your name) and gives each its own vibration pattern.</li><li>Mesh messages vibrate and appear on the E-Ink screen.</li><li>An optional listening hub shows live captions of speech in the room on the E-Ink screen and your phone.</li><li>The hub also takes a sign-language screen, with messages and alerts in Czech or Polish Sign Language. <a href="#/access#sign">How it works →</a></li></ul>
    <p class="small">Delivery by courier, or by a technician if needed. Set-up instructions as a video in Czech or Polish Sign Language and as text.</p></div>
  <div class="card"><div class="feature-icon">✋</div><h3>Deafblind</h3>
    <ul><li>Haptic band Pro in Braille layout: 6 motors on the forearm form one Braille cell, and 2 more signal a space and an alarm. You read messages by touch, letter by letter.</li><li>A Braille keyboard to reply, with every key confirmed by vibration.</li><li>Using it takes neither sight nor hearing.</li></ul>
    <p class="small">Delivery by courier, or by a technician if needed.</p></div>
</div>
<div class="callout"><p>Communicating with the crisis centre is voluntary. Your node shows alerts even if you never write to the centre or leave any contact details.</p></div>

<h2 id="deafblind">How it works for deafblind people</h2>
<div class="two">
  <div>
    <h3>Delivery and set-up</h3>
    <ul>
      <li>The network operator would contact you only if you want it to, and in the way you choose, such as through a carer, an interpreter or your organisation.</li>
      <li>If needed, a trained technician would bring the node. They would communicate the way you prefer: tactile sign language, Lorm, print-on-palm or Braille.</li>
      <li>With the technician you would set the vibration strength and reading speed, practise the patterns and mount the node. The case has tactile markings, and the solar plug can't go in the wrong way round.</li>
      <li>You can pair a trusted contact who receives your SOS. If you wanted, the technician would come back after a few weeks.</li>
    </ul>
  </div>
  <ol class="steps">
    <li><h3>A message arrives</h3><p>The node passes it to the band. All motors alert you with two long pulses.</p></li>
    <li><h3>You start reading</h3><p>Tap the band. Letters play as Braille cells on the 2 × 3 motors, at 1–4 per second as you set. Tap to pause, double-tap to repeat.</p></li>
    <li><h3>You reply</h3><p>Type on the Braille keyboard, and each character comes back as vibration. Enter sends the message over the mesh.</p></li>
    <li><h3>Alerts repeat</h3><p>Warnings from the crisis centre use a strong pattern that repeats until you hold a key to confirm.</p></li>
    <li><h3>SOS</h3><p>Hold two keys for 3 seconds to send an SOS to your trusted contacts and the crisis centre.</p></li>
  </ol>
</div>

<h2 id="build">Haptic band Pro: your own build</h2>
<p>The band is open hardware, so you can build one even though the state would supply it in the proposed model. It is based on an ESP32-S3 with a microphone that drives 8 linear resonant actuators (LRA) through haptic driver chips. It works with standard Meshtastic and needs no changes to its firmware: received messages reach the band through the Serial module in <code>TEXTMSG</code> mode. A simple single-motor band can use the External Notification module instead ({{UP_DOCS}}).</p>
<div class="two">
  <div><h3>Wiring</h3><ul>
    <li>XIAO <code>D4/SDA</code>, <code>D5/SCL</code> → TCA9548A I²C mux → 8 × DRV2605L (one per mux channel) → 8 × LRA.</li>
    <li>XIAO <code>D6/TX</code> → node GPIO16, XIAO <code>D7/RX</code> ← node GPIO15, common GND. Or wireless over BLE.</li>
    <li>Wrist layout (deaf): 8 motors in a ring, so the band can also show the direction of a sound. Braille layout (deafblind): 2 × 3 cell on the forearm + 2 control motors.</li>
    <li>1S LiPo 500–1000 mAh on the XIAO battery pads.</li>
  </ul></div>
  <div><h3>Node pins for add-ons</h3>{{PINS_ADDONS}}</div>
</div>
{{BOM_ADDONS}}
<div class="callout warn"><p><b>Status: reference design.</b> We will publish the band firmware and case files in the repository in <code>hardware/addons/</code>. Motors draw current spikes, so power them from the battery through the drivers, never from a GPIO. The case should be rounded and insulated, and no vibration may run continuously for more than a few seconds.</p></div>

<h2 id="sign">Messages in sign language</h2>
<p>Written Czech or Polish isn't every Deaf person's first language. The hub is therefore meant to show messages in sign language: Czech Sign Language (ČZJ), Polish Sign Language (PJM) or International Sign. It runs fully offline on the same NVIDIA Jetson Orin Nano as the listening hub and shows them on a 10″ screen.</p>
<div class="two">
  <ol class="steps">
    <li><h3>A message arrives</h3><p>The node passes it to the band. The band stores it and vibrates the sign-language pattern, three waves running around the wrist. The text also appears on the E-Ink screen.</p></li>
    <li><h3>You switch the system on</h3><p>Press the big button on the screen stand. The Jetson boots in about a minute and fetches the messages that arrived while it was off from the band over BLE.</p></li>
    <li><h3>The message plays</h3><p>The screen shows it in your sign language with captions. Tap to replay, hold to slow it down.</p></li>
    <li><h3>The system switches off again</h3><p>After 10 minutes without a touch the hub shuts down to save the battery. The band keeps receiving mesh messages and listening for sounds in the room.</p></li>
  </ol>
  <div>
    <h3>What you see in sign language</h3>
    <ul>
      <li>Crisis centre alerts (flood, evacuation, shelter, drinking water, power outage, all clear…) are meant to be pre-recorded videos made by Deaf native signers together with Deaf organisations. Each alert carries a template code. Place and time are added as text and fingerspelling.</li>
      <li>Other messages are shown as large, readable text. Machine translation of free text into sign language isn't reliable enough yet to use for alerts.</li>
      <li>The crisis centre would update the video library through a <a href="#/firmware#verify">signed release</a>, just like the firmware.</li>
      <li>You would choose the language when you register.</li>
    </ul>
  </div>
</div>
<div class="callout warn"><p><b>Status: reference design.</b> Deaf native signers have to make the videos, and an avatar does not replace them. Alerts on the band and the E-Ink screen don't depend on whether you switch the system on. Parts and where to buy: <a href="#/hardware#sign">Hardware → sign language</a>.</p></div>

<h2 id="compute">Which computer or GPU runs it</h2>
<p>The band recognises sounds by itself. It needs no GPU for that, so it keeps working in a blackout. Turning speech into text takes more computing power, and the optional listening hub does it. A Jetson Orin Nano is proposed for state supply. The table shows what else is enough for your own build.</p>
{{COMPUTE}}
<p class="small">These are rough planning values. Speech-to-text uses <a href="https://github.com/ggml-org/whisper.cpp" rel="noopener">whisper.cpp</a> or <a href="https://github.com/SYSTRAN/faster-whisper" rel="noopener">faster-whisper</a>, both open source and fully offline. The hub needs mains power or a large battery. In a blackout the band alone still delivers mesh messages and sound alerts.</p>

<div class="callout"><p>The schematics and parts for your own build are on the <a href="#/hardware">Hardware</a> page.</p></div>

<h2 id="register">Registration</h2>
<p>Nobody collects registrations yet. <a href="#/form#adapted">What the network operator would ask about</a></p>`,

    form: `
<p class="eyebrow">registration</p>
<h1>Registration</h1>
<p class="lede">Whoever runs the network, such as a municipality, a region or a crisis centre, would have its registration form here. Holdline is a prototype, so nobody collects registrations and no nodes are being delivered.</p>
<div class="placeholder">
<h2 id="operator">Space for the operator's form</h2>
<p>Every operator has its own hosting, database and rules, so there is no ready-made form. In the proposed model it would ask about:</p>
<ul>
<li id="adapted"><b>Adapted version:</b> which add-ons a person with a disability needs, and which sign language or Braille layout they use.</li>
<li id="technician"><b>Delivery:</b> the address, courier or technician, and how to contact the household.</li>
<li id="build"><b>Own build:</b> who builds their own node and doesn't need one delivered.</li>
</ul>
<p class="small"><b>For the operator:</b> questions about a disability collect health data (GDPR, Article 9). Before you open the form, settle the legal basis, who may read the data and how it is protected.</p>
</div>
<p>You can already read about the <a href="#/access">accessibility add-ons</a> and the <a href="#/hardware#pins">wiring and parts for your own build</a>.</p>`,

    faq: `
<p class="eyebrow">questions and answers</p>
<h1>Technical questions and answers</h1>
<p class="lede">How to assemble the node, wire it and get it on the network. If your answer isn't here, <a href="#/faq#ask">ask a question</a>. The answer is published in all three languages in the read-only channel.</p>
<div class="toc"><a href="#/faq#assembly">Common questions</a><a href="#/faq#ask">Ask a question</a><a href="#/faq#channel">Read-only channel</a></div>

<h2 id="assembly">Common questions</h2>
<details class="qa" open><summary>What do I have to do when the node arrives?</summary><div>
<p>In the proposed model the node arrives assembled, soldered, flashed and configured. What's left:</p>
<ol>
  <li>Screw on the antenna, always before the node gets power.</li>
  <li>Plug in the solar panel. The connector can't go in the wrong way round.</li>
  <li>Mount the node as high as you can, panel facing south.</li>
  <li>Look at the screen. It shows “No current messages.” or the latest alert.</li>
</ol></div></details>
<details class="qa"><summary>Do I need to solder?</summary><div><p>No. Delivered nodes would come fully assembled. Only people who build their own need to solder, and the schematics and pinout are published for them.</p></div></details>
<details class="qa"><summary>I want to build my own node. What are the steps?</summary><div>
<ol>
  <li><b>Test on the bench first.</b> Plug the DevKitC into USB and flash the <code>diy-s3-eink</code> image (see <a href="#/firmware#flash">First flash by cable</a>). Connect GPIO1 and GPIO7 to GND for this test, otherwise the firmware may read an empty battery or wait for the display. The serial log (115200 baud) shows <code>Holdline … on diy-s3-eink</code> and then an error, because the radio is missing. Remove both jumpers afterwards.</li>
  <li><b>Antenna on the radio module.</b> Always connect the antenna before the radio gets power. Transmitting without one can destroy the SX1262.</li>
  <li><b>Wire the radio</b> (SPI + BUSY, DIO1, RESET) using the <a href="#/hardware#pins">DIY build pinout</a>. Keep the wires short, under 10 cm.</li>
  <li><b>Wire the e-paper module</b> (SPI + DC, RST, BUSY). It shares 3V3 and GND.</li>
  <li><b>Power the node up again</b> and check that the screen draws and the log no longer reports a missing radio.</li>
  <li><b>Add power:</b> panel → charger → battery → 3.3 V regulator → 3V3 pin. Connect the 100k/100k battery divider to GPIO1.</li>
  <li><b>Put it in a box:</b> an IP65 case with a cable gland for the panel lead. The antenna goes outside, as high as possible.</li>
</ol>
<p>Parts and where to buy them: <a href="#/hardware#bom">Hardware → parts</a>.</p></div></details>
<details class="qa"><summary>Can I use an SX1276 / RFM95 radio instead of the SX1262?</summary><div><p>Not without changes. Holdline firmware expects an SX1262. The SX1276 has different pins (DIO0 instead of BUSY and DIO1), so you would have to change the board definition and build the firmware yourself. The SX1262 also uses less power and is more sensitive.</p></div></details>
<details class="qa"><summary>Which frequency do I use in Czechia and Poland?</summary><div><p>The EU 868 MHz band. It is fixed in Holdline firmware, which supports no other. For your own build, buy the 868 MHz version of the radio and antenna.</p></div></details>
<details class="qa"><summary>The screen stays blank. What now?</summary><div><p>On a ready-made node, check the solar plug and let the battery charge in daylight for a few hours. If that doesn't help, <a href="#/faq#ask">ask a question</a>. On your own build, check the BUSY and RST wiring, make sure the display model in the variant matches your panel (2.13″ and 2.9″ use different drivers) and measure 3.3 V on the module. On Heltec boards the display is powered through Vext (GPIO45, LOW = on).</p></div></details>
<details class="qa"><summary>How do I connect my node to the network?</summary><div><p>Delivered nodes would already be connected. On your own node, flash Holdline firmware first. The crisis centre then loads the channel and the network keys over a cable. Steps: <a href="#/hardware#connect">Hardware → connect a self-built node</a>.</p></div></details>
<details class="qa"><summary>How do I know the firmware is genuine?</summary><div><p>The <a href="#/firmware#verify">Firmware page</a> checks the SHA-512 hash and the ML-DSA-65 and Ed25519 signatures in your browser. Then compare the key fingerprint with the one in the GitHub README.</p></div></details>
<details class="qa"><summary>Can I connect a Braille keyboard or a haptic band myself?</summary><div><p>Yes. Both add-ons are open hardware. The keyboard uses I²C on GPIO17/18, and the haptic band Pro uses the serial module on GPIO15/16. Steps: <a href="#/access#build">Accessibility → your own build</a>.</p></div></details>
<details class="qa"><summary>What does the mesh do in a blackout?</summary><div><p>It keeps delivering messages after the cell towers go silent. The <a href="#/demo">blackout simulation</a> shows how that looks.</p></div></details>
<details class="qa"><summary>Can I chat with other users here?</summary><div><p>No. You can only ask a question. Questions and answers appear in the read-only channel, and users cannot comment on them.</p></div></details>

<h2 id="ask">Ask a question</h2>
<div class="two">
  <div>
    <p>Write your question in English, Czech or Polish. When you submit it, a pre-filled GitHub form opens, and you send it from there. You need a free GitHub account.</p>
    <ul>
      <li>A maintainer checks every question first. Only then does it appear in the read-only channel below, and the answer is added when it's ready.</li>
      <li>Approved questions are translated automatically into English, Czech and Polish.</li>
      <li>In a real deployment only the municipality's crisis centre would answer. No municipality has joined yet, so for now the project's maintainer does. The thread is locked, and users cannot reply in it.</li>
      <li>Your question is public on GitHub as soon as you send it, so <b>don't include personal data</b>. The municipality you choose is shown with it.</li>
    </ul>
  </div>
  <div class="card">
    <form class="f" id="ask-form">
      <label><span class="lbl">Country</span><select name="country" required><option value="">Choose…</option><option value="cz">Czechia</option><option value="pl">Poland</option><option value="none">General question, no municipality</option></select></label>
      <div class="place" id="ask-place" hidden>
        <label><span class="lbl"></span><select name="region"></select></label>
        <label><span class="lbl"></span><select name="district"></select></label>
        <label><span class="lbl"></span><select name="municipality"></select></label>
      </div>
      <label><span class="lbl">Short title</span><input type="text" name="title" maxlength="80" placeholder="e.g. Display stays blank after flashing"></label>
      <label><span class="lbl">Topic</span><select name="topic"><option>Assembly / wiring</option><option>Firmware / flashing</option><option>Solar / power</option><option>Network / connecting</option><option>Accessibility add-ons</option><option>Other</option></select></label>
      <label><span class="lbl">Your question</span><textarea name="question" required></textarea></label>
      <button class="btn primary" type="submit">Send the question →</button>
      <div class="form-msg" id="ask-msg" aria-live="polite"></div>
    </form>
  </div>
</div>

<h2 id="channel" class="channel-head">Read-only channel</h2>
<p class="small">Approved questions and answers, automatically translated into all three languages.</p>
<div class="channel" id="channel"><p class="empty">…</p></div>`,

    security: `
<p class="eyebrow">security model</p>
<h1>What the firmware hash and signatures protect</h1>
<h2>The difference between a hash and a signature</h2>
<p>A <b>SHA-512 hash</b> is a fingerprint of a file. If a single bit of the firmware changes, the hash comes out completely different. The manifest lists the expected hash, so the <a href="#/firmware#verify">Firmware page</a> can tell whether your <code>.bin</code> is bit for bit the file the publisher built. The hash alone doesn't tell you who built it.</p>
<p>A <b>signature</b> is the publisher's cryptographic stamp on the manifest. If anyone edits the manifest or swaps the firmware, the signature stops matching. The Firmware page checks it with the publisher's key, which is part of this site as <code>pubkey.json</code>.</p>
<h2>Why post-quantum cryptography</h2>
<p>Today's signatures, such as Ed25519, rely on maths that large quantum computers could break in the future. ML-DSA (FIPS 204) is a NIST standard designed to resist them. Ed25519 stays alongside it as a hybrid fallback.</p>
<div class="callout"><p>A valid signature proves that the release was published by the holder of this site's private key. It is <b>not</b> an endorsement by any government, regulator or other authority. Nor does it certify that the firmware is safe, free of bugs or legal in your country.</p></div>
<h2>How to check the public key</h2>
<p>A signature is only as trustworthy as the key you check it with. The Firmware page shows the SHA-512 fingerprint of each publisher key. Compare it with the fingerprint from another source, such as the GitHub README or a printed card handed over in person. If they differ, do not trust any PASS.</p>
<h2>What firmware signing does not cover</h2>
<ul>
  <li>Message encryption. Meshtastic handles that with its own per-channel mechanism, see the <a href="https://meshtastic.org/docs/overview/encryption/" rel="noopener">official docs</a>.</li>
  <li>Whether you may transmit. That is your responsibility, and bands, power and duty-cycle rules vary by country.</li>
  <li>Whether what this site says about Meshtastic is right. The site is unofficial, and the <a href="https://github.com/meshtastic/firmware" rel="noopener">Meshtastic firmware repository</a> takes precedence.</li>
</ul>
<h2>Verification step by step</h2>
<ol>
  <li>WebCrypto calculates the SHA-512 of the firmware image, and the result is compared with the hashes in <code>manifest.json</code>.</li>
  <li>The exact bytes of <code>manifest.json</code> are checked against <code>manifest.sig</code> with ML-DSA-65 and Ed25519 from the bundled noble library. For a PASS, the hash has to match and the signatures of every algorithm in <code>signature_algs</code> have to be valid.</li>
  <li>The key fingerprints (SHA-512 of each public key) are shown so that you can compare them with another source.</li>
  <li>Nothing is uploaded at any point.</li>
</ol>
<p>Publishers sign releases with <code>node tools/sign.mjs</code>, see the README.</p>`,

  },
};
