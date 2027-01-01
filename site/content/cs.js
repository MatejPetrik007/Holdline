const DISCLAIMER = `<p><b>Upozornění:</b> tento web je neoficiální a komunitní. Projekt Meshtastic s ním není spojený, neschválil ho ani ho nepodporuje. Firmware používáte na vlastní riziko. Provoz rádia LoRa podléhá regulaci a kmitočtová pásma, limity výkonu i licenční pravidla se v jednotlivých zemích liší. Před vysíláním si ověřte, co platí u vás, například v <a href="https://meshtastic.org/docs/" rel="noopener">oficiální dokumentaci Meshtastic</a>. Holdline je návrh projektu. Počítá s tím, že zařízení dodá stát, ale žádný úřad to neschválil.</p>`;

export default {
  ui: {
    brand: 'Holdline',
    nav: { crisis: 'Blackout a 72 hodin', home: 'Úvod', demo: 'Simulace blackoutu', hardware: 'Hardware', firmware: 'Firmware', solar: 'Solár', lab: 'Laboratoř', openhw: 'Open hardware', access: 'Přístupnost', form: 'Formulář', faq: 'Otázky a odpovědi', security: 'Bezpečnost', about: 'O projektu' },
    up: 'viz Meshtastic',
    copy: 'KOPÍROVAT', copied: 'ZKOPÍROVÁNO',
    pinCols: ['Součástka', 'Signál', 'Pin ESP32-S3', 'K čemu slouží'],
    bomCols: ["Díl", "Příklad", "Poznámka", "Kde koupit"],
    shopNote: "Odkazy vedou na vyhledávání v obchodech a nejsou to doporučení. Před objednáním ověřte dostupnost, cenu a to, že jde o verzi pro 868 MHz.",
    computeCols: ["Sestava", "Hardware", "GPU / akcelerátor", "Co dělá", "Příkon"],
    board: {
      aria: "Schéma pinů ESP32-S3-DevKitC-1 s GPIO pro e-paper displej, rádio SX1262, měření baterie a doplňky",
      sub: "DIY zapojení · najeďte na skupinu nebo pin",
      v33: "3V3 → rádio, e-paper",
      gnd: "GND (společná)",
      groups: {
        epaper: ["E-paper displej", "SPI + DC, RST, BUSY · GPIO2–7"],
        radio: ["LoRa rádio SX1262", "SPI + NRST, BUSY, DIO1 · GPIO8–14"],
        power: ["Napájení 3,3 V", "z LDO, nikdy ne 5 V"],
        gnd: ["Zem", "společná pro všechny moduly"],
        battery: ["Měření baterie", "dělič 100k/100k · GPIO1"],
        addon: ["Doplňky přístupnosti", "I²C 17/18 · haptika 21 · sériová linka náramku 15/16"],
        ui: ["Tlačítko BOOT", "už na desce · GPIO0"],
      },
      note: "Pořadí pinů odpovídá desce ESP32-S3-DevKitC-1 v1.1. Před pájením zkontrolujte potisk své desky. Schéma je pro ty, kdo si uzel staví nebo opravují sami.",
    },
    demo: {
      translate: "Automatický překlad", modes: ["Žádný · originál PL", "Jazyky příjemců", "Všechny jazyky"],
      packets: "{n} B · {p} pakety", autoTag: "auto",
      trNote: "Překládá se v centru ještě před odesláním, protože uzly při blackoutu nemají internet.",
      nodeScreen: "Displej uzlu", nodeLang: "Jazyk displeje", nodeHint: "Najeďte na uzel nebo na něj klepněte a uvidíte jeho displej.",
      langNames: { cs: "Čeština", pl: "Polski", en: "English" }, nodeOff: "vypnuto",
      who: "Krizové centrum · Cieszyn", outgoing: "Odchozí varování", fits: "{n} B · vejde se do jednoho paketu",
      channelLine: "Kanál OLZA · AES-256 · EU868", preset: "Preset LongFast · hop limit",
      routeCell: "SMS / cell broadcast", routeMesh: "Meshtastic mesh",
      mapLabel: "Mapa Cieszyna a Českého Těšína s mesh uzly na obou březích Olše",
      riverLabel: "Olše · hranice",
      legend: ["domácnost · varování přijato", "domácnost · čeká", "router na vyvýšeném místě", "BTS vysílač", "obecní relé"],
      replay: "Přehrát znovu", resend: "Odeslat znovu přes mesh", hopLimit: "Hop limit", speed: "Rychlost", speeds: ["Pomalu", "Normálně", "Rychle"],
      restore: "Obnovit všechny uzly", hint: "Kliknutím vypnete router nebo pojmenovaný dům. Potom varování odešlete znovu.", base: "základnová stanice",
      statsLabel: "Souhrn doručení", stats: ["Mobilní síť", "Domácnosti", "Max. skoků", "Vysílání", "Doba doručení"],
      nodes: { hq: "Krizové centrum", hospital: "Nemocnice", roof: "Střecha Těšín" },
      tipHq: "Krizové centrum: vysílá i routuje (ROUTER, stožár na střeše)", tipNode: "{name} ({c}) · {role} · kliknutím vypnete / zapnete",
      router: "router na vyvýšeném místě (ROUTER)", household: "domácí uzel (CLIENT_MUTE)", local: "obecní relé (místní anténa, CLIENT)",
      pills: { waiting: "čeká", sending: "odesílá", failed: "selhalo", delivered: "doručeno {r}/{t}" },
      phases: { normal: "SÍŤ V PROVOZU", blackout: "BLACKOUT · OBA BŘEHY", drained: "BATERIE VYSÍLAČŮ VYBITÉ", cell: "VAROVÁNÍ PŘES MOBILNÍ SÍŤ", mesh: "MESHTASTIC · ŘÍZENÝ FLOODING", done: "VAROVÁNÍ DORUČENO PŘES MESH" },
      log: {
        grid: "Síť v provozu · 3 BTS napájené ze sítě",
        meshReady: "Mesh: {r} vyvýšené routery + {n} domácích uzlů na baterii/solár, kanál OLZA",
        lost: "Výpadek proudu v Cieszyně i Českém Těšíně",
        battery: "BTS přešly na záložní baterie",
        depleted: "{t}: baterie vybitá, vysílač offline",
        sms: "SMS / cell broadcast → brány operátorů",
        noCell: "Žádný vysílač není dostupný · 0 obyvatel varováno",
        switching: "Přepínám na základnovou stanici Meshtastic…",
        resend: "──── nové odeslání přes mesh ────",
        translate: "Automatický překlad {from} → {to}",
        tx: "TX varování id=0x4F1A · {b} B · {p} pkt · hop_limit={h} · kanál OLZA",
        ack: "implicitní ACK · {from} přeposlal náš paket",
        quiet: "{n}: {from} to přeposlal dřív, mlčí",
        rx: "{n} ({c}) rx skok {hop} · SNR {snr} dB · přeposlání za {ms} ms",
        rxLimit: "{n} ({c}) rx skok {hop} · SNR {snr} dB · hop limit 0, nepřeposílá",
        rxHomes: "{k} domácností slyší {from} přímo · skok {hop} · CLIENT_MUTE, nepřeposílá",
        all: "Doručeno všem {t} domácnostem · {tx} vysílání · {q} obecních relé mlčelo",
        missed: "Nedoručeno: {n} domácností · pojmenované: {list}", offCount: " ({n} vypnuto)",
        tip: "Tip: zapněte router zpět nebo přidejte druhé vyvýšené místo, které pokryje stejné ulice, a odešlete varování znovu.",
      },
    },
    verify: {
      waiting: 'čekám na soubory: {n}/3',
      hash: 'SHA-512 firmwaru odpovídá manifestu', noHash: 'Manifest nemá SHA-512. Vydání do 0.0.4-dev tady ověřit nejde.', sig: 'Podpis', sigOk: 'platný pro klíč vydavatele', sigBad: 'NEPLATNÝ nebo chybí',
      fp: 'Otisk klíče vydavatele', meta: 'Vydání', error: 'Nelze ověřit',
      pass: 'PASS · pravé vydání', fail: 'FAIL · nenahrávat', test: 'TEST · pravé, ale nenasazovat',
      testNote: 'Soubor opravdu vydal tento projekt, ale jde jen o testovací sestavení. Testovací firmware věří vývojovému klíči, který je veřejný, takže pro něj falešné varování podepíše kdokoli. Do domácnosti takový uzel nepatří.',
      compare: 'Porovnejte otisky klíčů výše s otisky zveřejněnými jinde, v README na GitHubu nebo na tištěné kartičce. Pokud se liší, výsledku PASS nevěřte.',
    },
    releases: { testOnly: '<b>Zatím jsou tu jen testovací vydání.</b> Nejsou vyzkoušená na hardwaru a nejsou určená k nasazení.', board: 'Deska', commit: 'Upstream commit', built: 'Sestaveno', algs: 'Podpisové algoritmy', file: 'Soubor', size: 'Velikost', verify: 'Ověřit toto vydání', none: 'Zatím žádná vydání.', noHash: 'není, starší vydání' },
    ask: { place: { cz: ['Kraj', 'Okres', 'Obec'], pl: ['Vojvodství (województwo)', 'Okres (powiat)', 'Obec (gmina)'], pick: 'Vyberte…', failed: 'Seznam obcí se nepodařilo načíst. Obnovte stránku nebo zvolte obecný dotaz.' }, tooShort: 'Napište prosím trochu víc, alespoň 10 znaků.', opened: 'V nové záložce se otevřel formulář na GitHubu. Odešlete ho tam. Po schválení se otázka přeloží a objeví se v kanálu níže.' },
    channel: { answered: 'zodpovězeno', pending: 'čeká na odpověď', authority: 'Odpověď', translatedFrom: 'přeloženo z', empty: 'Zatím tu nejsou žádné otázky.' },
    footer: DISCLAIMER + '<p><a href="#/crisis">72 hodin a blackout: co dělat při výpadku proudu</a></p>' + `<p class="stamp">Web nepoužívá cookies, nikoho nesleduje a nic nenačítá od třetích stran. Firmware ověřuje přímo ve vašem prohlížeči. <a href="{{REPO}}">Zdrojový kód je na GitHubu</a>, hardware má licenci CERN-OHL-S-2.0, firmware GPL-3.0.</p>`,
  },

  pages: {
    crisis: `
<h1>Blackout a prvních 72 hodin: co dělat při výpadku proudu</h1>
<p class="lede">Při rozsáhlém výpadku proudu může přestat téct voda, topit topení a fungovat mobil i internet. Ministerstvo vnitra proto radí mít doma zásoby na první tři dny. Přehled níže vychází z jeho příručky <a href="https://www.72h.gov.cz/cs" rel="noopener">72 hodin</a>.</p>
<div class="callout bad"><p><b>Jde o život nebo zdraví? Volejte hned 112.</b> Pravidlo 72 hodin platí jen tam, kde nikomu nehrozí bezprostřední nebezpečí.</p></div>

<h2 id="zasoby">Co si připravit na 72 hodin</h2>
<ul>
  <li><b>Pitná voda:</b> 2 litry na dospělého a den, tedy 6 litrů na tři dny. I s vařením a hygienou počítejte s 10 až 15 litry denně.</li>
  <li><b>Jídlo</b>, které nemusíte vařit ani ohřívat.</li>
  <li><b>Rádio na baterie</b>, náhradní baterie a nabitá powerbanka.</li>
  <li><b>Hotovost</b> v mincích a menších bankovkách. Platební karty a bankomaty nepůjdou.</li>
  <li><b>Teplé oblečení a deky</b> pro všechny v domácnosti.</li>
  <li><b>Důležitá telefonní čísla</b> napsaná na papíře.</li>
</ul>

<h2 id="vypadek">Co dělat, když vypadne proud</h2>
<ol>
  <li>Zkontrolujte pojistky a podívejte se, jestli se u sousedů svítí.</li>
  <li>Odpojte spotřebiče, nejjednodušeji hlavním jističem.</li>
  <li>Zapněte rádio na baterie a sledujte obecní rozhlas.</li>
  <li>Telefonujte, jen když musíte. Přetížená síť brzdí i záchranáře.</li>
  <li>Držte teplo v jedné místnosti a zavřete dveře do ostatních.</li>
  <li>Nepřibližujte se ke spadlému vedení. Nahlaste ho obci nebo dodavateli elektřiny.</li>
  <li>Po obnovení proudu zkontrolujte sporák, ostatní spotřebiče a jídlo v lednici a mrazáku.</li>
</ol>

<h2 id="komunikace">Jak získat informace bez internetu a mobilního signálu</h2>
<p>Mobilní vysílače mají jen omezené záložní baterie. Když proud nejde na velkém území, může po čase vypadnout volání i data. Zůstává rozhlas na baterie, obecní rozhlas, sirény a úřední deska.</p>
<p>Pro takovou situaci je určený <a href="#/home">Holdline</a>, návrh rádiové sítě, ve které má každý dům malý solární uzel s displejem. Krizové řízení obce pošle zprávu, třeba kde stojí cisterna s vodou, a uzly si ji předají bez proudu ze sítě, bez operátora a bez internetu. Jak to funguje, ukazuje <a href="#/demo">simulace blackoutu</a>.</p>
<div class="callout"><p>Holdline je nezávislý návrh projektu. Není součástí kampaně 72 hodin, žádný úřad ho neschválil a zásoby ani rádio nenahrazuje.</p></div>

<h2 id="otazky">Časté otázky</h2>
<details class="qa" open><summary>Co je příručka 72 hodin?</summary><div><p>Příručka Ministerstva vnitra o tom, jak doma zvládnout první tři dny krize, například výpadku elektřiny nebo vody. Ke stažení je na <a href="https://www.72h.gov.cz/cs/ke-stazeni" rel="noopener">72h.gov.cz</a>.</p></div></details>
<details class="qa"><summary>Kolik vody potřebuji na 72 hodin?</summary><div><p>K pití 6 litrů na dospělého, tedy 2 litry denně. Se započtením vaření a hygieny vychází 30 až 45 litrů na osobu na tři dny.</p></div></details>
<details class="qa"><summary>Funguje při blackoutu mobil a internet?</summary><div><p>Zpočátku možná ano, ale nespoléhejte na to. Vysílače mají omezené záložní baterie a při výpadku na velkém území mohou přestat fungovat.</p></div></details>
<details class="qa"><summary>Jak může obec varovat obyvatele bez proudu a internetu?</summary><div><p>Obecním rozhlasem a sirénami, pokud mají záložní napájení, a rozhlasovým vysíláním. Další možností je rádiová síť LoRa s vlastním solárním napájením, kterou navrhuje Holdline. Ta doručí i text, ke kterému se dá vrátit.</p></div></details>

<h2 id="zdroje">Zdroje</h2>
<p>Ministerstvo vnitra ČR: <a href="https://www.72h.gov.cz/cs/o-projektu" rel="noopener">pravidlo 72 hodin</a>, <a href="https://www.72h.gov.cz/cs/voda" rel="noopener">voda</a>, <a href="https://www.72h.gov.cz/cs/bez-elektriny" rel="noopener">když vypadne elektrický proud</a>, <a href="https://www.72h.gov.cz/cs/informace-komunikace" rel="noopener">informace a komunikace</a>. Ověřeno 24. 12. 2026. Pokud se rady liší, platí web ministerstva.</p>
`,
    about: `
<h1>O projektu Holdline</h1>

<h2>Kdo za Holdline stojí</h2>
<div class="founder">
  <img src="/founder.jpg" alt="Matej Petrík" width="480" height="600" loading="lazy">
  <div>
    <p><b>Matej Petrík</b>, Founder</p>
    <p>O techniku se zajímá od dětství, k bezpečnosti ho přivedla válka na Ukrajině. V Holdline se obojí spojilo.</p>
    <p>Studuje teritoriální studia na FSV UK a bezpečnostní politiku na CEVRO v Praze. Na Úřadu vlády ČR pracoval na bezpečnostní agendě u ministra pro evropské záležitosti. Má elektrotechnickou kvalifikaci podle § 6.</p>
    <p>Je absolventem programů YPALA a Nexteria, organizoval veřejné debaty o bezpečnosti a účastnil se programu Svět 2.0.</p>
    <p>Holdline vznikl na hackathonu v rámci Cross-Border Dialogue v Českém Těšíně, který vedlo <a href="https://www.informedsociety.cz/" rel="noopener">Centrum pro informovanou společnost</a>. Matej projekt od té doby rozvíjí. Domácnosti v obci mají díky němu dostat varování a spojit se s krizovým řízením i tehdy, když vypadne proud, mobilní síť a internet.</p>
    <p><b>Kontakt:</b> <a href="mailto:founder@holdline.cz">founder@holdline.cz</a> · <a href="https://www.linkedin.com/in/matejpetrik" rel="noopener">LinkedIn</a> · <a href="https://threema.id/NU8HBND2" rel="noopener">Threema</a></p>
  </div>
</div>`,

    home: `
<section class="hero">
  <div>
    <p class="eyebrow">open hardware · off-grid · ESP32-S3 + E-Ink</p>
    <h1>Solární mesh uzel, který si postavíte doma</h1>
    <p class="lede">Když vypadne proud, mobilní síť i internet, dostane domácnost varování od krizového řízení na malý uzel s E-Ink displejem. Uzly si zprávy předávají rádiem LoRa a běží na firmwaru <a href="https://meshtastic.org" rel="noopener">Meshtastic</a>. Podle návrhu by je domácnosti dostaly od státu už složené. Schémata jsou otevřená, takže si uzel může kdokoli postavit i sám. Pro neslyšící, nevidomé a hluchoslepé jsou navržené doplňky, například Braillova klávesnice a haptický náramek. Pravost firmwaru si před nahráním ověříte v prohlížeči.</p>
    <div class="cta">
      <a class="btn primary" href="#/demo">Podívejte se, jak funguje při blackoutu →</a>
      <a class="btn" href="#/hardware#pins">Postavit vlastní uzel</a>
      <a class="btn" href="#/faq">Otázky a odpovědi</a>
      <a class="btn" href="#/access">Přístupnost</a>
    </div>
  </div>
  {{DEVICE}}
</section>

<div class="grid">
  <div class="card"><div class="feature-icon">⌁</div><span class="num">01</span><h3>Zprávy bez internetu</h3><p>Uzly tvoří síť LoRa a zprávu si předávají jeden druhému. Nepotřebují k tomu internet, SIM karty ani mobilní síť. Které desky podporujeme, najdete na stránce <a href="#/hardware#boards">Hardware</a>.</p></div>
  <div class="card"><div class="feature-icon">▤</div><span class="num">02</span><h3>Úsporný E-Ink displej</h3><p>E-Ink drží poslední obraz i bez proudu, takže zprávu přečtete, i když se baterie vybije. Zapojení pinů je na stránce <a href="#/hardware#pins">Hardware</a>.</p></div>
  <div class="card"><div class="feature-icon">✓</div><span class="num">03</span><h3>Ověřitelný firmware</h3><p>Každé vydání má manifest s hashi SHA-512, podepsaný postkvantovým algoritmem ML-DSA-65 (FIPS 204) a algoritmem Ed25519. Platný podpis dokazuje, že soubor pochází od vydavatele. Neznamená, že ho schválil nějaký úřad.</p></div>
  <a class="card" href="#/solar"><div class="feature-icon">☀</div><span class="num">04</span><h3>Běží na slunce</h3><p>Panel 2–6 W a jeden článek 18650 udrží uzel v chodu i v noci a za zataženo. →</p></a>
  <a class="card" href="#/hardware#pins"><div class="feature-icon">⚒</div><span class="num">05</span><h3>Hotový uzel, nebo vlastní stavba</h3><p>V navrhovaném modelu uzel dorazí složený a stačí zapojit solární panel a umístit ho. Schéma, zapojení pinů i seznam dílů jsou veřejné pro ty, kdo si chtějí postavit vlastní. →</p></a>
  <a class="card" href="#/access"><div class="feature-icon">⠿</div><span class="num">06</span><h3>Doplňky pro neslyšící a nevidomé</h3><p>K uzlu jsou navržené doplňky, například Braillova klávesnice a haptický náramek. Také jsou open source, takže si je můžete postavit. →</p></a>
</div>

<div class="cta"><a class="btn accent" href="#/firmware#verify">Ověřit soubor firmwaru</a><a class="btn" href="#/firmware#build">Sestavit vlastní firmware</a><a class="btn" href="#/solar#lab">Kalkulačky vysílání a soláru →</a></div>

<div class="two">
  <div>
    <h2>Ověření firmwaru</h2>
    <p>Stránka <a href="#/firmware#verify">Firmware</a> spočítá hash SHA-512 vašeho <code>.bin</code>, porovná ho s manifestem a ověří podpisy ML-DSA-65 a Ed25519 veřejným klíčem vydavatele. Všechno proběhne ve vašem prohlížeči. Zobrazený otisk klíče pak porovnejte s otiskem v repozitáři na GitHubu nebo na tištěné kartičce. Podrobnosti jsou na stránce <a href="#/security">Bezpečnost</a>.</p>
    <p>Firmware Holdline je Meshtastic s naším modulem a úpravami. Jak ho sestavit a nahrát do desky, najdete na stránce <a href="#/firmware#flash">Firmware</a>, podrobnosti v <a href="{{REPO}}/blob/main/firmware/README.md" rel="noopener">repozitáři Holdline</a>.</p>
  </div>
  <div>
    <h2>Otázky a odpovědi</h2>
    <p>Zeptat se můžete česky, anglicky nebo polsky. Schválená otázka se automaticky přeloží do všech tří jazyků a zveřejní se i s odpovědí v kanálu jen pro čtení. V provozu má odpovídat krizový štáb obce. Zatím není zapojená žádná obec, takže odpovídá správce projektu.</p>
    <p>Uživatelé si na webu mezi sebou psát nemohou, takže v kanálu zůstávají jen otázky a odpovědi. <a href="#/faq#ask">Položit otázku →</a></p>
  </div>
</div>`,


    demo: `
<p class="eyebrow">simulace · Cieszyn (PL) / Český Těšín (CZ)</p>
<h1>Blackout na Olši</h1>
<p class="lede">Na obou březích řeky vypadl proud. Mobilní vysílače vydrží na baterie pár hodin a pak utichnou. Krizové centrum v Cieszyně potřebuje říct zhruba 300 domácnostem v obou zemích, kde najdou vodu a nabíjení. Simulace ukazuje, jak varování v mobilní síti selže a jak se pak do každého domu dostane přes mesh: ze střešního stožáru krizového centra, z vysoké střechy v Českém Těšíně a z vodojemu v Mnisztwu.</p>
<div id="sim"></div>

<div class="two">
  <div class="card"><h2>Proč telefony utichnou</h2>
    <p>Vysílač potřebuje proud ze sítě a funkční spojení s páteřní sítí. Většina má baterie na pár hodin. Při dlouhém blackoutu v celém regionu vypadávají jeden po druhém a SMS ani cell broadcast pak nemají kudy projít.</p>
    <p>Na hranici se přidává další problém. Každá země varuje přes vlastní operátory, takže obyvatel Českého Těšína s českou SIM kartou nemusí varování polského úřadu vůbec dostat, i když ten úřad sídlí pár set metrů daleko za mostem.</p></div>
  <div class="card"><h2>Proč mesh funguje dál</h2>
    <p>Uzly Meshtastic jsou malá rádia LoRa s minimální spotřebou. Jeden článek 18650 a <a href="#/solar">solární panel</a> velikosti dlaně je udrží v chodu celé dny. Nepotřebují vysílač, SIM kartu ani operátora a E-Ink displej ukáže varování i bez telefonu.</p>
    <p>Polsko i Česko používají stejné bezlicenční pásmo EU868, takže uzly na obou březích mohou být v jednom kanálu.</p></div>
</div>

<h2>Jak se zpráva šíří</h2>
<ol class="steps">
  <li><h3>Centrum vysílá i přeposílá</h3><p>Uzel krizového centra je na vysokém stožáru na střeše a pracuje jako router. Varování odvysílá s hop limitem (výchozí je 3) a zároveň přeposílá provoz pro celé okolí. Všechny uzly v dosahu ho uslyší ve stejný okamžik. Ve městě je dosah typicky 1–5 km, z vyvýšeného místa mnohem větší, a při přímé viditelnosti překonaly spoje Meshtasticu přes 300 km. V simulaci dosáhne samotné centrum přímo na 291 z 314 domů.</p></li>
  <li><h3>Vyvýšená místa doplní mezery</h3><p>Dva další routery, na střeše v Českém Těšíně a na vodojemu v Mnisztwu, paket jednou přepošlou. Pokryjí tak ulice, na které anténa centra nevidí, třeba Mosty a Koňákov. Většina domů dostane varování na jeden nebo dva skoky, ať má město 30 domů, nebo 3 000.</p></li>
  <li><h3>Domácnosti nepřeposílají, obecní relé ano</h3><p>Běžné domácí uzly mají v simulaci roli <code>CLIENT_MUTE</code>: varování přijmou a zobrazí, ale dál ho nevysílají. Kdyby každý paket opakovaly stovky domů, sdílený kanál by zahltily. V okrajových vesnicích je jeden dům s místní anténou v běžné roli <code>CLIENT</code> (trojúhelníky na mapě). Chvíli počká a varování přepošle, pokud předtím neuslyší, že to už udělal router nebo soused.</p></li>
  <li><h3>Duplikáty se zahazují</h3><p>Každý paket má ID. Uzel, který ho už viděl, kopii zahodí, takže dům v dosahu centra i routeru ukáže varování jen jednou. Hop limit (nejvýš 7) omezuje, kolikrát se paket přepošle. S počtem domů nesouvisí.</p></li>
  <li><h3>Centrum pozná, že zpráva odešla</h3><p>Když uslyší, že jeho paket někdo přeposlal, bere to jako implicitní potvrzení.</p></li>
  <li><h3>Když jedno místo vypadne</h3><p>Vypněte střechu v Českém Těšíně a odešlete varování znovu. Do Mostů a Koňákova dojde i tak, skok po skoku přes obecní relé ve Stanislavicích a v Koňákově. Vypněte k tomu i Stanislavice a řetěz se přeruší: 19 domů varování nedostane. S vypnutou střechou nastavte hop limit na 1 a bez varování zůstanou i domy kolem Koňákova. Ve skutečné obci by měla každá ulice ležet aspoň ve dvou kruzích. Centrum potřebuje vlastní záložní napájení, protože když vypadne, neodejde nic.</p></li>
  <li><h3>Jazyk displeje</h3><p>Každý uzel má vlastní jazyk displeje: češtinu, polštinu, nebo angličtinu. V simulaci na uzel najeďte a jazyk změňte. Krizové centrum napíše varování jednou a zvolí, jestli odejde jen originál, automatické překlady do jazyků příjemců, nebo všechny jazyky. Překládá se v centru před odesláním, protože uzly při blackoutu nemají internet. Pokud jazyk uzlu mezi odeslanými není, uzel ukáže originál. S každým jazykem přibývají bajty a nad 233 B se varování rozdělí do několika paketů.</p></li>
</ol>

<h2>Mobilní síť a mesh při blackoutu</h2>
<div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Mobilní síť</th><th>Meshtastic mesh</th></tr></thead><tbody>
<tr><td>Potřebuje proud ze sítě</td><td>Ano, baterie vydrží hodiny</td><td>Ne, baterie a solár vydrží dny</td></tr>
<tr><td>Centrální bod selhání</td><td>Vysílače, páteř, jádro sítě</td><td>Jen krizové centrum, pokud každou ulici pokrývají dvě vyvýšená místa</td></tr>
<tr><td>Přes hranici PL–CZ</td><td>Oddělení operátoři i varovné systémy</td><td>Jeden společný kanál na obou březích</td></tr>
<tr><td>Kapacita</td><td>Hlas, data, video</td><td>Jen krátký text, asi 200 bajtů na zprávu, sdílený vysílací čas</td></tr>
<tr><td>Příprava</td><td>Telefon má skoro každý u sebe</td><td>Uzly musí být rozmístěné, nabité a v kanálu ještě před blackoutem, proto by je domácnosti dostávaly <a href="#/hardware#pins">už složené</a></td></tr>
</tbody></table></div>
<p class="small">Mesh nenahrazuje sirény, rozhlas ani pochůzky dům od domu. Je to kanál navíc pro chvíli, kdy ostatní vypadnou. Neslyšící a hluchoslepí by stejné varování dostali jako vibrace přes <a href="#/access">haptický náramek</a>. Simulace zjednodušuje dosah a časování a nepočítá s terénem ani s kolizemi paketů. Polohy uzlů jsou ilustrační.</p>`,
    hardware: `
<p class="eyebrow">open hardware</p>
<h1>Hardware: hotový uzel, nebo vlastní stavba</h1>
<p class="lede">V navrhovaném modelu by každá domácnost dostala od státu uzel složený, nahraný a otestovaný a nic by nemusela pájet. Holdline je zatím prototyp a uzly se nerozvážejí. Schémata, zapojení pinů a seznam dílů jsou veřejné, aby si uzel mohl kdokoli postavit, opravit nebo vylepšit doma.</p>
<div class="toc"><a href="#/hardware#box">Obsah balení</a><a href="#/hardware#paths">Tři cesty k uzlu</a><a href="#/hardware#boards">Kandidátní desky</a><a href="#/hardware#heltec-pins">Pinout desky Heltec</a><a href="#/hardware#pins">Pinout DIY sestavy</a><a href="#/hardware#bom">Díly a kde je koupit</a><a href="#/hardware#connect">Připojení vlastního uzlu</a><a href="#/hardware#sign">Znakový jazyk: díly</a></div>

<h2 id="box">Co by dorazilo v krabici</h2>
<div class="two">
  <div>
    <ul>
      <li>Složený uzel v krabičce IP65: deska, rádio LoRa, E-Ink displej, baterie, nabíječka a regulátor. Všechno je zapojené a zapájené, nahraný je <a href="#/firmware#verify">ověřený firmware</a> a nastavený je region <code>EU_868</code> i kanál sítě.</li>
      <li>Anténa se šroubovacím konektorem SMA.</li>
      <li>Solární panel s konektorem, který nejde zapojit obráceně.</li>
      <li>Držák a tištěný rychlý návod, na požádání v Braillově písmu nebo velkým písmem.</li>
    </ul>
  </div>
  <ol class="steps">
    <li><h3>Našroubujte anténu</h3><p>Vždy jako první, ještě před připojením napájení.</p></li>
    <li><h3>Zapojte solární panel</h3><p>Nic dalšího zapojovat nemusíte a nářadí nepotřebujete.</p></li>
    <li><h3>Umístěte uzel vysoko, panelem na jih</h3><p>Na parapet, balkon nebo střechu. Nejvíc záleží na výšce.</p></li>
    <li><h3>Podívejte se na displej</h3><p>Ukáže „Žádná aktuální zpráva.“, nebo poslední výstrahu.</p></li>
  </ol>
</div>

<h2 id="paths">Tři cesty k uzlu</h2>
<div class="grid">
  <div class="card"><span class="num">A · VÝCHOZÍ</span><h3>Složený uzel</h3><p>V navrhovaném modelu by ho dostala každá registrovaná adresa a nic by se nemuselo pájet. Termíny doručení by provozovatel sítě zveřejňoval v <a href="#/faq#channel">kanálu jen pro čtení</a>.</p></div>
  <a class="card" href="#/hardware#pins"><span class="num">B · VOLITELNĚ</span><h3>Vlastní stavba</h3><p>Zapojení pinů, seznam dílů a postup připojení najdete níže. →</p></a>
  <a class="card" href="#/access"><span class="num">C</span><h3>Neslyšící, nevidomí, hluchoslepí</h3><p>Složený uzel s doplňky, které potřebujete. Při registraci by šlo požádat i o doručení a nastavení technikem. →</p></a>
</div>

<h2 id="boards">Desky ESP32-S3 s E-Ink displejem</h2>
<p>Uzel je navržený pro desku ESP32-S3 s displejem E-Ink (e-paper), na kterém ukazuje zprávy a telemetrii s minimální spotřebou. Kdo si chce všechno zapojit sám, najde postup u <a href="#/hardware#pins">DIY sestavy</a>.</p>
<div class="callout warn"><p>Firmware Holdline sestavujeme jen pro desky v tabulce a na hardwaru zatím neběžel. Heltec Wireless Paper kupujte ve verzi V1.1 nebo novější. Starší V1.0 má jiný displej a firmware ji nepodporuje. Desku i anténu vybírejte pro pásmo 868 MHz.</p></div>

<h3>Kandidátní desky</h3>
<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Deska</th><th>Env</th><th>Displej</th><th>LoRa rádio</th><th>Stav</th></tr></thead><tbody>
<tr><td><b>Heltec Wireless Paper</b></td><td><code>heltec-wireless-paper</code></td><td>2,13″</td><td>SX1262</td><td>kandidát · referenční deska webu</td></tr>
<tr><td><b>Heltec Vision Master E213</b></td><td><code>heltec-vision-master-e213</code></td><td>2,13″</td><td>SX1262</td><td>kandidát</td></tr>
<tr><td><b>Heltec Vision Master E290</b></td><td><code>heltec-vision-master-e290</code></td><td>2,9″</td><td>SX1262</td><td>kandidát</td></tr>
<tr><td><b>DIY: ESP32-S3-DevKitC-1 + SX1262 + e-paper</b></td><td><code>diy-s3-eink</code></td><td>2,13″ SPI</td><td>modul SX1262</td><td>open hardware · <a href="#/hardware#pins">návod</a></td></tr>
</tbody></table></div>

<h3 id="heltec-pins">Heltec Wireless Paper: pinout</h3>
<p>Všechno je už zapojené na desce. Tabulka se hodí při ladění, připojování doplňků a čtení souboru varianty. Zdroj: <code>variants/esp32s3/heltec_wireless_paper/variant.h</code> ({{UP}}).</p>
{{PINS_HELTEC}}
<p class="small">Které GPIO zůstávají volné pro doplňky (Braillova klávesnice, haptický náramek), záleží na revizi desky. Než cokoli připojíte, zkontrolujte potisk konektoru na desce a soubor varianty.</p>

<h3>Jak si desku ověřit</h3>
<ol>
  <li>V repozitáři Holdline otevřete <a href="{{REPO}}/blob/main/firmware/household/platformio/holdline.ini" rel="noopener"><code>holdline.ini</code></a> a najděte sekci <code>[env:holdline-…]</code> pro svou desku.</li>
  <li>Zkontrolujte displej a piny. DIY deska má definici ve složce <a href="{{REPO}}/tree/main/firmware/household/variants/diy_s3_eink" rel="noopener"><code>firmware/household/variants/diy_s3_eink</code></a>. Desky Heltec přebíráme z Meshtasticu ve verzi, která je zapsaná v souboru <a href="{{REPO}}/blob/main/firmware/household/UPSTREAM" rel="noopener"><code>UPSTREAM</code></a>.</li>
  <li>Porovnejte je s potiskem na desce a s <a href="https://meshtastic.org/docs/hardware/devices/" rel="noopener">popisem zařízení v dokumentaci Meshtasticu</a>.</li>
</ol>

<h2 id="pins">Pinout DIY sestavy (ESP32-S3-DevKitC-1)</h2>
<p>Pinout potřebujete, jen když si uzel stavíte nebo opravujete sami. Dodávané uzly by byly zapojené stejně.</p>
<p>Tabulka popisuje připojení modulu SX1262 a SPI e-paper modulu k desce ESP32-S3-DevKitC-1. Čísla GPIO odpovídají desce Heltec Wireless Paper. Definice pro firmware je v repozitáři v <a href="{{REPO}}/blob/main/firmware/household/variants/diy_s3_eink/variant.h" rel="noopener"><code>firmware/household/variants/diy_s3_eink/variant.h</code></a> a počítá s displejem 2,13″ (250 × 122, řadič SSD1680).</p>
{{BOARD}}
{{PINS_DIY}}
<div class="callout warn"><p><b>Než zapnete napájení,</b> připojte anténu. Rádio i displej napájejte <b>3,3 V</b>, nikdy 5 V. Zkontrolujte, že mají všechny moduly společnou zem (GND). Nenapájejte pin 3V3 z regulátoru, když je zapojené USB, pokud deska nemá ochranu. Při nahrávání odpojte baterii.</p></div>
<p>Zapojení napájení: <a href="#/solar#power">Solár → napájecí řetězec</a>.</p>

<h2 id="bom">Díly a kde je koupit</h2>
{{BOM}}
<p>Návrhové soubory jsou v <a href="{{REPO}}">repozitáři</a> ve složce <code>hardware/</code>, definice desky pro firmware ve složce <code>firmware/household/variants/diy_s3_eink/</code>. Hardware má licenci CERN-OHL-S-2.0, firmware GPL-3.0 stejně jako Meshtastic. Díly pro doplňky: <a href="#/access#build">Přístupnost → vlastní stavba</a>.</p>

<h2 id="sign">Displej pro znakový jazyk: díly a nákup</h2>
<p>Pro neslyšící, jejichž prvním jazykem je znakový jazyk, má hub ukazovat zprávy ve znakovém jazyce. Běží na stejném počítači NVIDIA Jetson Orin Nano jako živé titulky, takže k poslechovému hubu stačí přidat displej, baterii a tlačítko. Systém je běžně vypnutý. Když přijde zpráva, náramek zavibruje, abyste věděli, že ho máte zapnout. Podrobnosti: <a href="#/access#sign">Přístupnost → zprávy ve znakovém jazyce</a>.</p>
{{BOM_SIGN}}
<p class="small">V navrhovaném modelu by znakový displej dostal od státu složený a nastavený každý, kdo ho potřebuje.</p>

<h2 id="connect">Připojení vlastního uzlu</h2>
<p class="small">Postup je pro uzly, které jste si postavili sami. Dodávané uzly by byly už nastavené.</p>
<ol class="steps">
  <li><h3>Nahrajte firmware Holdline</h3><p>Postup je na stránce <a href="#/firmware#flash">Firmware</a>. Pásmo EU 868 MHz, které platí v Česku i v Polsku, má nastavené napevno.</p></li>
  <li><h3>Zkontrolujte, že uzel běží</h3><p>Displej ukáže „Unit is not activated“, česky „Jednotka není aktivována“. Jazyk přepnete tlačítkem na uzlu nebo v <a href="{{REPO}}/releases" rel="noopener">aplikaci Holdline</a>, která se k němu připojí přes Bluetooth.</p></li>
  <li><h3>Uzel aktivuje krizové centrum</h3><p>Kanál a klíče sítě do něj nahraje kabelem. Do té doby uzel nic nevysílá a výstrahy neukazuje. Žádné centrum ještě neběží, protože Holdline je zatím jen návrh.</p></li>
</ol>`,

    firmware: `
<p class="eyebrow">firmware</p>
<h1>Firmware: stažení, ověření a vlastní sestavení</h1>
<p class="lede">Stáhněte si soubory pro svou desku a ověřte, že je nikdo nezměnil. Pokud nechcete věřit hotové binárce, sestavte si firmware ze zdrojových kódů podle postupu níže.</p>
<div class="toc"><a href="#/firmware#releases">Stáhnout firmware</a><a href="#/firmware#verify">Ověřit soubor firmwaru</a><a href="#/firmware#flash">První nahrání kabelem</a><a href="#/firmware#build">Sestavit vlastní firmware</a></div>

<h2 id="releases">Stažení firmwaru</h2>
<p>Vyberte svou desku a stáhněte obraz firmwaru, <code>manifest.json</code> a <code>manifest.sig</code>. Pak je <a href="#/firmware#verify">ověřte níže</a>.</p>
<ul>
  <li><code>firmware.bin</code> je aktualizace pro uzel, na kterém už Holdline běží.</li>
  <li><code>firmware.factory.bin</code> je úplný obraz pro <a href="#/firmware#flash">první nahrání</a> do nové desky. Vydání 0.0.4-dev a starší ho nemají.</li>
</ul>
<div id="rel-list"><p>…</p></div>

<h2 id="verify">Ověření firmwaru</h2>
<p>Přetáhněte sem tři soubory vydání. Kontrola proběhne ve vašem prohlížeči pomocí WebCrypto a přibalené postkvantové knihovny. Žádný soubor se nikam nenahrává.</p>
<p>Vydání jsou podepsaná postkvantovým algoritmem ML-DSA-65 (FIPS 204), který standardizoval NIST, a navíc algoritmem Ed25519 jako hybridní zálohou. Platný podpis znamená, že vydání pochází od vydavatele tohoto webu. <b>Neznamená</b>, že ho schválila vláda nebo jiná autorita.</p>
<div class="drops">
  <label class="drop" data-kind="bin"><b>firmware.bin</b><span class="small">nebo firmware.factory.bin</span><span class="fname">přetáhněte soubor nebo klikněte</span><input type="file" accept=".bin,application/octet-stream"></label>
  <label class="drop" data-kind="manifest"><b>manifest.json</b><span class="small">obsahuje hash souboru</span><span class="fname">přetáhněte soubor nebo klikněte</span><input type="file" accept=".json,application/json"></label>
  <label class="drop" data-kind="sig"><b>manifest.sig</b><span class="small">{ "ML-DSA-65": "…", "Ed25519": "…" }</span><span class="fname">přetáhněte soubor nebo klikněte</span><input type="file"></label>
</div>
<div class="cta" style="margin-top:0"><button class="btn" id="v-try" type="button">Vyzkoušet na nejnovějším vydání</button><button class="btn" id="v-reset" type="button">Reset</button><span class="small" id="v-status" style="align-self:center">čekám na soubory: 0/3</span></div>
<div id="v-result" aria-live="polite"></div>

<h2 id="flash">První nahrání kabelem</h2>
<p>Do nové desky se firmware poprvé nahrává přes USB, a to jako úplný obraz s koncovkou <code>.factory.bin</code>. Se samotným <code>firmware.bin</code> prázdná deska nenaběhne.</p>
<ol class="steps">
  <li><h3>Stáhněte a ověřte obraz pro svou desku</h3><p>V <a href="#/firmware#releases">seznamu vydání</a> otevřete svou desku, stáhněte <code>firmware.factory.bin</code>, <code>manifest.json</code> a <code>manifest.sig</code> a <a href="#/firmware#verify">ověřte je</a>. Vydání 0.0.4-dev a starší tento obraz nemají. U nich si ho <a href="#/firmware#build">sestavte sami</a>.</p></li>
  <li><h3>Připojte anténu a USB</h3><p><b>Anténa patří na desku jako první.</b> Vysílání bez ní může zničit rádio. Baterii při nahrávání odpojte. U desky ESP32-S3-DevKitC-1 použijte konektor s popiskem UART.</p></li>
  <li><h3>Nahrajte obraz na adresu 0x0</h3><p>Nejjednodušší je <a href="https://espressif.github.io/esptool-js/" rel="noopener">webový nástroj Espressifu</a>, výrobce čipu. Otevřete ho v prohlížeči Chrome nebo Edge, vyberte soubor a jako adresu zadejte <code>0x0</code>.</p><p>V příkazovém řádku použijte <a href="https://docs.espressif.com/projects/esptool/en/latest/esp32s3/installation.html" rel="noopener">esptool</a> ve složce s obrazem:</p><pre><code>esptool --chip esp32s3 write-flash 0x0 firmware.factory.bin</code></pre><p>Když se nástroj k desce nepřipojí, podržte tlačítko BOOT (na deskách Heltec PRG) a krátce stiskněte RST.</p></li>
  <li><h3>Podívejte se na displej</h3><p>Po restartu ukáže „Unit is not activated“. Jak pokračovat, popisuje <a href="#/hardware#connect">Připojení vlastního uzlu</a>.</p></li>
</ol>

<h2 id="build">Vlastní sestavení firmwaru</h2>
<p>Vlastní sestavení je nejsilnější způsob ověření, protože firmware přeložíte z přesně daného commitu a nemusíte věřit hotové binárce. Firmware Holdline je Meshtastic v pevně dané verzi s naším modulem a úpravami. Zdrojový kód Meshtasticu si skript stáhne sám. Čistý Meshtastic výstrahy Holdline nezobrazí.</p>
<ol class="steps">
  <li><h3>Připravte si počítač</h3><p>Potřebujete Linux, macOS nebo WSL ve Windows a v něm git, Node.js 20 nebo novější a Python 3.10 až 3.14. Na Ubuntu doinstalujte i balíček <code>python3-venv</code>.</p></li>
  <li><h3>Vyberte složku</h3><p>V cestě k ní nesmí být mezera, jinak sestavení skončí chybou.</p><p>Pokud chcete výsledek porovnat s vydáním nahoře, potřebujete Linux a stejné složky, jaké používá server GitHubu, protože cesty ovlivňují obsah souboru. Připravíte je takto:</p><pre><code>sudo mkdir -p /home/runner/work/Holdline
sudo chown -R "$USER" /home/runner
cd /home/runner/work/Holdline
export PLATFORMIO_CORE_DIR=/home/runner/.platformio</code></pre></li>
  <li><h3>Naklonujte repozitář Holdline</h3><p>Do <code>version</code> napište verzi, kterou chcete sestavit. Najdete ji nahoře v seznamu vydání.</p><pre><code>version=0.0.5-dev
git clone https://github.com/MatejPetrik007/Holdline.git
cd Holdline
git checkout "firmware-v$version"</code></pre></li>
  <li><h3>Nainstalujte nástroje</h3><p>PlatformIO i jeho balíčky mají pevně dané verze, aby výsledek vyšel vždy stejně.</p><pre><code>python3 -m venv build/venv
source build/venv/bin/activate
PIP_CONSTRAINT=firmware/household/constraints-build.txt pip install -r firmware/household/requirements-build.txt</code></pre></li>
  <li><h3>Sestavte firmware</h3><p>Pro jinou desku napište <code>heltec-vision-master-e213</code>, <code>heltec-vision-master-e290</code> nebo <code>diy-s3-eink</code>. První sestavení trvá asi 10 až 20 minut a zabere na disku 8 GB.</p><pre><code>HOLDLINE_VERSION="$version" firmware/household/build.sh heltec-wireless-paper</code></pre></li>
  <li><h3>Porovnejte hash</h3><p>Spočítejte hash SHA-512 souboru <code>firmware.bin</code>. Ve složkách z kroku 2 má vyjít stejný jako u téhož vydání nahoře.</p><pre><code>sha512sum build/out/heltec-wireless-paper/firmware.bin</code></pre></li>
  <li><h3>Nahrajte ho do desky</h3><p>Pro novou desku je v <code>build/out/heltec-wireless-paper/</code> soubor <code>firmware.factory.bin</code>. Dál pokračujte jako při <a href="#/firmware#flash">prvním nahrání kabelem</a>.</p></li>
</ol>
<p>Podrobnosti a testy bez hardwaru jsou v souboru <a href="{{REPO}}/blob/main/firmware/README.md" rel="noopener">firmware/README.md</a> v repozitáři Holdline. Holdline stojí na projektu <a href="https://github.com/meshtastic/firmware" rel="noopener">Meshtastic</a>.</p>`,

    solar: `
<p class="eyebrow">napájení mimo síť</p>
<h1>Solární napájení uzlu</h1>
<p class="lede">Uzel potřebuje velmi málo energie. Dnešní monokrystalické panely jsou levné a účinné a použitelný výkon dávají i pod mrakem. Malý panel a jeden článek Li-ion tak udrží uzel v chodu ve dne i v noci bez připojení k elektrické síti.</p>

<div class="grid">
  <div class="card"><div class="feature-icon">⚡</div><h3>Spotřeba</h3><p>Uzel s ESP32-S3 a SX1262 většinu času spí nebo poslouchá a E-Ink odebírá proud jen při změně obrazu. Průměrný odběr bývá pár desítek miliampér, v úsporném režimu často méně.</p></div>
  <div class="card"><div class="feature-icon">☀</div><h3>Panel</h3><p>Monokrystalické panely přemění zhruba 20 % slunečního světla. Panel 2 W o velikosti dlaně vyrobí za průměrný den víc energie, než uzel spotřebuje.</p></div>
  <div class="card"><div class="feature-icon">🔋</div><h3>Baterie</h3><p>Jeden článek 18650 (≈ 11 Wh) pokryje několik dní bez slunce. Na zimu nebo pro routery přidejte druhý článek paralelně.</p></div>
</div>

<h2>Odhad podle datasheetu</h2>
<div class="math">Průměr uzlu: 30 mA × 3,7 V ≈ 0,11 W → ≈ 2,7 Wh za den<br>
Baterie: 1 × 18650, 3000 mAh × 3,7 V ≈ 11 Wh → ≈ 4 dny úplně bez slunce<br>
Léto, panel 2 W: 2 W × 3 sluneční hodiny × 0,7 ztráty ≈ 4,2 Wh za den ✓<br>
Středoevropská zima (≈ 1 sluneční hodina): panel 5–6 W a 2 články ✓</div>
<div class="callout"><p>Pro vlastní sestavu použijte <a href="#/solar#solar-lab">solární kalkulačku</a>. Zadáte výkon panelu, kapacitu baterie a odběr a dostanete výdrž pro libovolný měsíc i simulaci dvou týdnů počasí.</p></div>
<p class="small">Kapacita článku a výkon panelu jsou jmenovité hodnoty. Průměrný odběr a sluneční hodiny jsou odhad, na konkrétní desce změřené nejsou. Skutečná spotřeba závisí na roli (klient nebo router), překreslování displeje, Bluetooth, GPS a vysílacím výkonu, proto ji před návrhem sestavy změřte USB měřákem.</p>

<h2 id="power">Napájecí řetězec</h2>
{{POWER_CHAIN}}
<p>Kompletní zapojení s čísly pinů: <a href="#/hardware#pins">Hardware → pinout DIY sestavy</a>.</p>

<h2>Tipy k instalaci</h2>
<ul>
  <li>Natočte panel na jih a kvůli zimě ho skloňte asi o 45–60°. Ze strmějšího panelu lépe sjede sníh.</li>
  <li><b>Články Li-ion se nesmí nabíjet pod 0 °C.</b> Do mrazu použijte nabíječku s teplotní ochranou, která nabíjení včas zastaví. Články LiFePO4 nepomůžou. Pod nulou se nesmí nabíjet ani ony a firmware s jejich napětím nepočítá.</li>
  <li>Použijte vodotěsnou krabičku IP65 s odvětrávacím ventilkem a venkovní anténu dejte co nejvýš. Na výšce záleží víc než na výkonu.</li>
  <li>Úsporný režim nezapínejte. Firmware Holdline po aktivaci mezi zprávami spí sám.</li>
</ul>`,


    access: `
<p class="eyebrow">přístupnost</p>
<h1>Zprávy pro neslyšící, nevidomé a hluchoslepé</h1>
<p class="lede">Navrhovaný model počítá s tím, že neslyšícím, nevidomým a hluchoslepým lidem dodá stát uzel složený, nastavený a otestovaný i s doplňky, které potřebují. S nastavením by na požádání pomohl technik. Haptický náramek a displej pro znakový jazyk jsou zatím referenční návrh.</p>
<div class="toc"><a href="#/access#who">Kdo by co dostal</a><a href="#/access#deafblind">Jak to funguje pro hluchoslepé</a><a href="#/access#build">Haptický náramek Pro: vlastní stavba</a><a href="#/access#sign">Zprávy ve znakovém jazyce</a><a href="#/access#compute">Jaký počítač nebo GPU</a><a href="#/form#adapted">Registrace</a></div>

<h2 id="who">Kdo by co dostal</h2>
<div class="grid">
  <div class="card"><div class="feature-icon">⠿</div><h3>Nevidomí a slabozrací</h3>
    <ul><li>Braillova klávesnice (6- nebo 8bodová, akordová), která píše přímo do uzlu.</li><li>Zprávy v aplikaci Holdline přečte nahlas odečítač obrazovky v telefonu.</li><li>Hmatové značky na krabičce a tlačítkách, rychlý návod v Braillově písmu a jako audio.</li></ul>
    <p class="small">Doručení kurýrem, v případě potřeby technikem.</p></div>
  <div class="card"><div class="feature-icon">≋</div><h3>Neslyšící a nedoslýchaví</h3>
    <ul><li>Haptický náramek Pro s 8 motorky kolem zápěstí.</li><li>Náramek sám rozpozná důležité zvuky (siréna, požární hlásič, zvonek, klepání, vaše jméno) a každému dá vlastní vibrační vzor.</li><li>Zprávy z mesh zavibrují a objeví se na E-Ink displeji.</li><li>Volitelný poslechový hub zobrazuje živé titulky řeči v místnosti na E-Ink displeji a v telefonu.</li><li>K hubu patří i znakový displej se zprávami a varováními v českém nebo polském znakovém jazyce. <a href="#/access#sign">Jak to funguje →</a></li></ul>
    <p class="small">Doručení kurýrem, v případě potřeby technikem. Návod k nastavení jako video v českém znakovém jazyce a jako text.</p></div>
  <div class="card"><div class="feature-icon">✋</div><h3>Hluchoslepí</h3>
    <ul><li>Haptický náramek Pro v Braillově rozložení: 6 motorků na předloktí tvoří jeden Braillův znak, další 2 hlásí mezeru a poplach. Zprávy se čtou hmatem, písmeno po písmenu.</li><li>Braillova klávesnice pro odpověď, každou klávesu potvrdí vibrace.</li><li>Ovládání nevyžaduje zrak ani sluch.</li></ul>
    <p class="small">Doručení kurýrem, v případě potřeby technikem.</p></div>
</div>
<div class="callout"><p>Komunikace s krizovým štábem je dobrovolná. Varování vám uzel ukáže, i když štábu nikdy nenapíšete a nenecháte na sebe kontakt.</p></div>

<h2 id="deafblind">Jak to funguje pro hluchoslepé</h2>
<div class="two">
  <div>
    <h3>Doručení a nastavení</h3>
    <ul>
      <li>Provozovatel sítě by vás kontaktoval, jen pokud o to stojíte, a způsobem, který si vyberete, třeba přes asistenta, tlumočníka nebo vaši organizaci.</li>
      <li>V případě potřeby by uzel přivezl vyškolený technik. Komunikoval by tak, jak vám vyhovuje: taktilním znakovým jazykem, Lormovou abecedou, psaním do dlaně nebo Braillovým písmem.</li>
      <li>S technikem byste nastavili sílu vibrací a rychlost čtení, procvičili vzory a namontovali uzel. Krabička má hmatové značky a solární konektor nejde zapojit obráceně.</li>
      <li>S uzlem lze spárovat důvěryhodnou osobu, která dostane vaše SOS. Na přání by technik po pár týdnech přišel znovu.</li>
    </ul>
  </div>
  <ol class="steps">
    <li><h3>Přijde zpráva</h3><p>Uzel ji předá náramku. Všechny motorky vás upozorní dvěma dlouhými pulzy.</p></li>
    <li><h3>Začnete číst</h3><p>Ťukněte na náramek. Písmena běží jako Braillovy znaky na motorcích 2 × 3, podle nastavení 1–4 za sekundu. Ťuknutím čtení pozastavíte, dvojím ťuknutím ho zopakujete.</p></li>
    <li><h3>Odpovíte</h3><p>Pište na Braillově klávesnici, každý znak se vrátí jako vibrace. Zprávu do mesh odešlete klávesou Enter.</p></li>
    <li><h3>Varování se opakuje</h3><p>Varování krizového štábu má silný vzor, který se opakuje, dokud ho nepotvrdíte podržením klávesy.</p></li>
    <li><h3>SOS</h3><p>Když podržíte dvě klávesy 3 sekundy, odejde SOS vašim důvěryhodným osobám a krizovému štábu.</p></li>
  </ol>
</div>

<h2 id="build">Haptický náramek Pro: vlastní stavba</h2>
<p>Náramek je open hardware, takže si ho můžete postavit, i když by ho v navrhovaném modelu dodával stát. Základem je ESP32-S3 s mikrofonem, který přes haptické budiče ovládá 8 lineárních rezonančních aktuátorů (LRA). Funguje se standardním Meshtasticem bez úprav jeho firmwaru: přijaté zprávy jdou do náramku přes modul Serial v režimu <code>TEXTMSG</code>. Jednoduchý náramek s jedním motorkem může místo toho použít modul External Notification ({{UP_DOCS}}).</p>
<div class="two">
  <div><h3>Zapojení</h3><ul>
    <li>XIAO <code>D4/SDA</code>, <code>D5/SCL</code> → I²C mux TCA9548A → 8 × DRV2605L (jeden na kanál muxu) → 8 × LRA.</li>
    <li>XIAO <code>D6/TX</code> → GPIO16 uzlu, XIAO <code>D7/RX</code> ← GPIO15 uzlu, společná GND. Nebo bezdrátově přes BLE.</li>
    <li>Rozložení na zápěstí (neslyšící): 8 motorků v kruhu, takže náramek ukáže i směr zvuku. Braillovo rozložení (hluchoslepí): znak 2 × 3 na předloktí + 2 ovládací motorky.</li>
    <li>1S LiPo 500–1000 mAh na bateriové plošky XIAO.</li>
  </ul></div>
  <div><h3>Piny uzlu pro doplňky</h3>{{PINS_ADDONS}}</div>
</div>
{{BOM_ADDONS}}
<div class="callout warn"><p><b>Stav: referenční návrh.</b> Firmware náramku a soubory krabičky zveřejníme v repozitáři v <code>hardware/addons/</code>. Motorky mají proudové špičky, proto je napájejte z baterie přes budiče, nikdy z GPIO. Krabička má být zaoblená a izolovaná a žádná vibrace nesmí trvat nepřetržitě déle než pár sekund.</p></div>

<h2 id="sign">Zprávy ve znakovém jazyce</h2>
<p>Psaná čeština nebo polština není pro každého neslyšícího prvním jazykem. Hub proto má umět ukázat zprávy ve znakovém jazyce: českém (ČZJ), polském (PJM) nebo v mezinárodním znakovém systému. Běží úplně offline na stejném počítači NVIDIA Jetson Orin Nano jako poslechový hub a zobrazuje je na 10″ displeji.</p>
<div class="two">
  <ol class="steps">
    <li><h3>Přijde zpráva</h3><p>Uzel ji předá náramku. Náramek si ji uloží a zavibruje vzorem pro znakový jazyk: tři vlny dokola kolem zápěstí. Text se zároveň objeví na E-Ink displeji.</p></li>
    <li><h3>Zapnete systém</h3><p>Stiskněte velké tlačítko na stojanu displeje. Jetson naběhne zhruba za minutu a přes BLE si z náramku stáhne zprávy, které přišly, když byl vypnutý.</p></li>
    <li><h3>Zpráva se přehraje</h3><p>Displej ji ukáže ve vašem znakovém jazyce s titulky. Dotykem ji přehrajete znovu, podržením zpomalíte.</p></li>
    <li><h3>Systém se zase vypne</h3><p>Po 10 minutách bez dotyku se hub sám vypne a šetří baterii. Náramek dál přijímá zprávy z mesh a hlídá zvuky v místnosti.</p></li>
  </ol>
  <div>
    <h3>Co uvidíte ve znakovém jazyce</h3>
    <ul>
      <li>Varování krizového štábu (povodeň, evakuace, úkryt, pitná voda, výpadek proudu, konec nebezpečí…) mají být předtočená videa, která natočí neslyšící rodilí mluvčí s organizacemi neslyšících. Varování nese kód šablony. Místo a čas se doplní textem a prstovou abecedou.</li>
      <li>Ostatní zprávy se zobrazí jako velký čitelný text. Strojový překlad volného textu do znakového jazyka zatím není dost spolehlivý, aby se dal používat na varování.</li>
      <li>Knihovnu videí by krizový štáb aktualizoval <a href="#/firmware#verify">podepsaným vydáním</a>, stejně jako firmware.</li>
      <li>Jazyk byste si vybrali při registraci.</li>
    </ul>
  </div>
</div>
<div class="callout warn"><p><b>Stav: referenční návrh.</b> Videa musí natočit neslyšící rodilí mluvčí, avatar je nenahradí. Varování na náramku a na E-Ink displeji nezávisí na tom, jestli systém zapnete. Díly a nákup: <a href="#/hardware#sign">Hardware → znakový jazyk</a>.</p></div>

<h2 id="compute">Jaký počítač nebo GPU stačí</h2>
<p>Zvuky rozpoznává přímo náramek. GPU k tomu nepotřebuje, takže to funguje i při blackoutu. Převod řeči na text je náročnější a stará se o něj volitelný poslechový hub. Pro dodávku od státu je navržený Jetson Orin Nano. Tabulka ukazuje, co dalšího stačí pro vlastní stavbu.</p>
{{COMPUTE}}
<p class="small">Hodnoty jsou orientační. Řeč na text převádí <a href="https://github.com/ggml-org/whisper.cpp" rel="noopener">whisper.cpp</a> nebo <a href="https://github.com/SYSTRAN/faster-whisper" rel="noopener">faster-whisper</a>, obojí je open source a běží úplně offline. Hub potřebuje síť nebo velkou baterii. Při blackoutu doručuje zprávy z mesh i zvuková upozornění dál samotný náramek.</p>

<div class="callout"><p>Schémata a díly pro vlastní stavbu jsou na stránce <a href="#/hardware">Hardware</a>.</p></div>

<h2 id="register">Registrace</h2>
<p>Registrace zatím nikdo nesbírá. <a href="#/form#adapted">Na co by se provozovatel sítě ptal</a></p>`,

    form: `
<p class="eyebrow">registrace</p>
<h1>Registrace</h1>
<p class="lede">Registrační formulář by tu měl ten, kdo síť provozuje, třeba obec, kraj nebo krizový štáb. Holdline je prototyp, registrace nikdo nesbírá a uzly se nerozvážejí.</p>
<div class="placeholder">
<h2 id="operator">Místo pro formulář provozovatele</h2>
<p>Každý provozovatel má vlastní hosting, databázi a pravidla, proto tu hotový formulář není. V navrhovaném modelu by se ptal na:</p>
<ul>
<li id="adapted"><b>Upravenou verzi:</b> které doplňky člověk s postižením potřebuje a jaký znakový jazyk nebo rozložení Braillova písma používá.</li>
<li id="technician"><b>Doručení:</b> adresu, kurýra nebo technika a způsob, jak domácnost kontaktovat.</li>
<li id="build"><b>Vlastní stavbu:</b> kdo si uzel postaví sám a nepotřebuje ho doručit.</li>
</ul>
<p class="small"><b>Pro provozovatele:</b> otázky na postižení znamenají sběr údajů o zdraví (GDPR, článek 9). Než formulář spustíte, vyřešte právní základ, kdo smí údaje číst a jak jsou chráněné.</p>
</div>
<p>Už teď si můžete přečíst o <a href="#/access">doplňcích pro přístupnost</a> a o <a href="#/hardware#pins">zapojení a dílech pro vlastní stavbu</a>.</p>`,

    faq: `
<p class="eyebrow">otázky a odpovědi</p>
<h1>Technické otázky a odpovědi</h1>
<p class="lede">Jak uzel složit, zapojit a připojit do sítě. Pokud tu odpověď nenajdete, <a href="#/faq#ask">položte otázku</a>. Odpověď se zveřejní ve všech třech jazycích v kanálu jen pro čtení.</p>
<div class="toc"><a href="#/faq#assembly">Časté dotazy</a><a href="#/faq#ask">Položit otázku</a><a href="#/faq#channel">Kanál jen pro čtení</a></div>

<h2 id="assembly">Časté dotazy</h2>
<details class="qa" open><summary>Co mám udělat, když uzel dorazí?</summary><div>
<p>V navrhovaném modelu přijde uzel složený, zapájený, nahraný a nastavený. Zbývá:</p>
<ol>
  <li>Našroubujte anténu, vždy dřív, než uzel dostane napájení.</li>
  <li>Zapojte solární panel. Konektor nejde zapojit obráceně.</li>
  <li>Umístěte uzel co nejvýš, panelem na jih.</li>
  <li>Podívejte se na displej. Ukáže „Žádná aktuální zpráva.“, nebo poslední výstrahu.</li>
</ol></div></details>
<details class="qa"><summary>Musím pájet?</summary><div><p>Ne. Dodávané uzly by byly kompletně složené. Pájí jen ten, kdo si staví vlastní uzel, a kvůli tomu jsou schémata a zapojení pinů zveřejněné.</p></div></details>
<details class="qa"><summary>Chci si postavit vlastní uzel. Jak na to krok za krokem?</summary><div>
<ol>
  <li><b>Nejdřív test na stole.</b> Připojte DevKitC přes USB a nahrajte obraz <code>diy-s3-eink</code> (viz <a href="#/firmware#flash">první nahrání kabelem</a>). GPIO1 a GPIO7 při tom spojte s GND, jinak může firmware naměřit vybitou baterii nebo čekat na displej. V sériovém logu (115200 baud) se objeví <code>Holdline … on diy-s3-eink</code> a pak chyba, že chybí rádio. Obě propojky potom odstraňte.</li>
  <li><b>Anténa na rádiový modul.</b> Anténu připojte vždy dřív, než rádio dostane napájení. Vysílání bez ní může zničit SX1262.</li>
  <li><b>Zapojte rádio</b> (SPI + BUSY, DIO1, RESET) podle <a href="#/hardware#pins">pinoutu DIY sestavy</a>. Vodiče mají být krátké, pod 10 cm.</li>
  <li><b>Zapojte e-paper modul</b> (SPI + DC, RST, BUSY). Sdílí 3V3 a GND.</li>
  <li><b>Zapněte uzel znovu</b> a ověřte, že displej kreslí a log už chybějící rádio nehlásí.</li>
  <li><b>Přidejte napájení:</b> panel → nabíječka → baterie → regulátor 3,3 V → pin 3V3. Na GPIO1 připojte dělič baterie 100k/100k.</li>
  <li><b>Vložte vše do krabičky</b> IP65 s kabelovou průchodkou pro panel. Anténa patří ven a co nejvýš.</li>
</ol>
<p>Díly a kde je koupit: <a href="#/hardware#bom">Hardware → díly</a>.</p></div></details>
<details class="qa"><summary>Můžu místo SX1262 použít SX1276 / RFM95?</summary><div><p>Bez úprav ne. Firmware Holdline počítá s rádiem SX1262. SX1276 má jiné piny (DIO0 místo BUSY a DIO1), takže byste museli změnit definici desky a firmware si sestavit sami. SX1262 má také nižší spotřebu a lepší citlivost.</p></div></details>
<details class="qa"><summary>Jakou frekvenci použít v Česku a Polsku?</summary><div><p>Pásmo EU 868 MHz. Firmware Holdline ho má nastavené napevno a jiné nepodporuje. Pro vlastní stavbu kupte rádio i anténu ve verzi 868 MHz.</p></div></details>
<details class="qa"><summary>Displej zůstává prázdný. Co teď?</summary><div><p>U hotového uzlu zkontrolujte solární konektor a nechte baterii pár hodin nabíjet na denním světle. Pokud to nepomůže, <a href="#/faq#ask">položte otázku</a>. U vlastní stavby zkontrolujte zapojení BUSY a RST, ověřte, že model displeje ve variantě odpovídá vašemu panelu (2,13″ a 2,9″ mají jiné ovladače), a změřte 3,3 V na modulu. Na deskách Heltec se displej napájí přes Vext (GPIO45, LOW = zapnuto).</p></div></details>
<details class="qa"><summary>Jak připojím uzel do sítě?</summary><div><p>Dodávané uzly by byly už připojené. Do vlastního uzlu nejdřív nahrajte firmware Holdline. Kanál a klíče sítě do něj pak kabelem nahraje krizové centrum. Postup: <a href="#/hardware#connect">Hardware → připojení vlastního uzlu</a>.</p></div></details>
<details class="qa"><summary>Jak poznám, že je firmware pravý?</summary><div><p>Stránka <a href="#/firmware#verify">Firmware</a> v prohlížeči zkontroluje hash SHA-512 a podpisy ML-DSA-65 a Ed25519. Potom porovnejte otisk klíče s tím, který je v README na GitHubu.</p></div></details>
<details class="qa"><summary>Můžu si Braillovu klávesnici nebo haptický náramek připojit sám?</summary><div><p>Ano. Oba doplňky jsou open hardware. Klávesnice používá I²C na GPIO17/18, haptický náramek Pro sériový modul na GPIO15/16. Postup: <a href="#/access#build">Přístupnost → vlastní stavba</a>.</p></div></details>
<details class="qa"><summary>Co mesh dělá při blackoutu?</summary><div><p>Doručuje zprávy dál, i když mobilní vysílače utichnou. Jak to vypadá, ukazuje <a href="#/demo">simulace blackoutu</a>.</p></div></details>
<details class="qa"><summary>Můžu si tu psát s ostatními uživateli?</summary><div><p>Ne. Na webu lze jen položit otázku. Otázky a odpovědi se objevují v kanálu jen pro čtení a uživatelé je nemohou komentovat.</p></div></details>

<h2 id="ask">Položit otázku</h2>
<div class="two">
  <div>
    <p>Otázku napište česky, anglicky nebo polsky. Po odeslání se otevře předvyplněný formulář na GitHubu a odešlete ho tam. Potřebujete bezplatný účet GitHub.</p>
    <ul>
      <li>Každou otázku nejdřív zkontroluje správce. Teprve potom se zveřejní v kanálu jen pro čtení níže a odpověď se doplní, jakmile bude hotová.</li>
      <li>Schválené otázky se automaticky překládají do angličtiny, češtiny a polštiny.</li>
      <li>V provozu má odpovídat jen krizový štáb obce. Zatím není zapojená žádná obec, takže odpovídá správce projektu. Vlákno je zamčené a uživatelé si v něm odpovídat nemohou.</li>
      <li>Otázka je na GitHubu veřejná hned po odeslání, <b>nepište do ní proto osobní údaje</b>. Zobrazí se u ní i vybraná obec.</li>
    </ul>
  </div>
  <div class="card">
    <form class="f" id="ask-form">
      <label><span class="lbl">Země</span><select name="country" required><option value="cz" selected>Česko</option><option value="pl">Polsko</option><option value="none">Obecný dotaz, bez obce</option></select></label>
      <div class="place" id="ask-place" hidden>
        <label><span class="lbl"></span><select name="region"></select></label>
        <label><span class="lbl"></span><select name="district"></select></label>
        <label><span class="lbl"></span><select name="municipality"></select></label>
      </div>
      <label><span class="lbl">Krátký název</span><input type="text" name="title" maxlength="80" placeholder="např. Po nahrání zůstává displej prázdný"></label>
      <label><span class="lbl">Téma</span><select name="topic"><option>Sestavení / zapojení</option><option>Firmware / nahrávání</option><option>Solár / napájení</option><option>Síť / připojení</option><option>Doplňky pro přístupnost</option><option>Jiné</option></select></label>
      <label><span class="lbl">Vaše otázka</span><textarea name="question" required></textarea></label>
      <button class="btn primary" type="submit">Odeslat otázku →</button>
      <div class="form-msg" id="ask-msg" aria-live="polite"></div>
    </form>
  </div>
</div>

<h2 id="channel" class="channel-head">Kanál jen pro čtení</h2>
<p class="small">Schválené otázky a odpovědi, automaticky přeložené do všech tří jazyků.</p>
<div class="channel" id="channel"><p class="empty">…</p></div>`,

    security: `
<p class="eyebrow">bezpečnostní model</p>
<h1>Co chrání hash a podpisy firmwaru</h1>
<h2>Rozdíl mezi hashem a podpisem</h2>
<p><b>Hash SHA-512</b> je otisk souboru. Když se ve firmwaru změní jediný bit, hash vyjde úplně jiný. Manifest obsahuje očekávaný hash, takže stránka <a href="#/firmware#verify">Firmware</a> pozná, jestli se váš <code>.bin</code> bit po bitu shoduje se souborem, který sestavil vydavatel. Kdo ho sestavil, ale ze samotného hashe nepoznáte.</p>
<p><b>Podpis</b> je kryptografické razítko vydavatele na manifestu. Když někdo manifest upraví nebo firmware vymění, podpis přestane sedět. Stránka Firmware ho kontroluje klíčem vydavatele, který je součástí webu jako <code>pubkey.json</code>.</p>
<h2>Proč postkvantová kryptografie</h2>
<p>Dnešní podpisy, například Ed25519, stojí na matematice, kterou by budoucí velké kvantové počítače mohly prolomit. ML-DSA (FIPS 204) je standard NIST navržený tak, aby odolal i jim. Ed25519 zůstává vedle něj jako hybridní záloha.</p>
<div class="callout"><p>Platný podpis dokazuje, že vydání zveřejnil držitel soukromého klíče tohoto webu. <b>Není</b> to schválení vládou, regulátorem ani jinou autoritou. Nepotvrzuje ani, že je firmware bezpečný, bez chyb nebo ve vaší zemi legální.</p></div>
<h2>Jak ověřit veřejný klíč</h2>
<p>Podpis je jen tak důvěryhodný jako klíč, kterým ho ověřujete. Stránka Firmware ukazuje otisk SHA-512 každého klíče vydavatele. Porovnejte ho s otiskem z jiného zdroje, například z README na GitHubu nebo z tištěné kartičky předané osobně. Pokud se liší, žádnému výsledku PASS nevěřte.</p>
<h2>Co podepisování firmwaru neřeší</h2>
<ul>
  <li>Šifrování zpráv. To zajišťuje Meshtastic vlastním mechanismem pro každý kanál, viz <a href="https://meshtastic.org/docs/overview/encryption/" rel="noopener">oficiální dokumentace</a>.</li>
  <li>Legálnost vysílání. Za tu odpovídáte vy. Pásma, výkon a pravidla střídy se liší podle země.</li>
  <li>Správnost informací o Meshtasticu. Tento web je neoficiální, rozhodující je <a href="https://github.com/meshtastic/firmware" rel="noopener">repozitář firmwaru Meshtastic</a>.</li>
</ul>
<h2>Technický postup ověření</h2>
<ol>
  <li>Z obrazu firmwaru se přes WebCrypto spočítá SHA-512 a porovná se s hashi v <code>manifest.json</code>.</li>
  <li>Přesné bajty <code>manifest.json</code> se ověří proti <code>manifest.sig</code> algoritmy ML-DSA-65 a Ed25519 z přibalené knihovny noble. Pro výsledek PASS musí sedět hash a zároveň platit podpisy všech algoritmů ze <code>signature_algs</code>.</li>
  <li>Zobrazí se otisky klíčů (SHA-512 každého veřejného klíče), abyste je mohli porovnat s jiným zdrojem.</li>
  <li>Nic se přitom nikam nenahrává.</li>
</ol>
<p>Vydavatelé podepisují vydání příkazem <code>node tools/sign.mjs</code>, viz README.</p>`,

  },
};
