const DISCLAIMER = `<p><b>Zastrzeżenie:</b> to nieoficjalna strona społecznościowa. Projekt Meshtastic nie jest z nią powiązany, nie zatwierdził jej ani jej nie wspiera. Każdego firmware'u używasz na własne ryzyko. Korzystanie z radia LoRa podlega regulacjom, a pasma, limity mocy i zasady licencyjne różnią się w zależności od kraju. Przed nadawaniem sprawdź, co obowiązuje w twojej lokalizacji, np. w <a href="https://meshtastic.org/docs/" rel="noopener">oficjalnej dokumentacji Meshtastic</a>. Holdline to propozycja projektu. Zakłada, że urządzenia dostarczy państwo, ale żaden urząd tego nie zatwierdził.</p>`;

export default {
  ui: {
    brand: 'Holdline',
    nav: { crisis: 'Blackout i 72 godziny', home: 'Start', demo: 'Symulacja blackoutu', hardware: 'Sprzęt', firmware: 'Firmware', solar: 'Solar', lab: 'Laboratorium', openhw: 'Open hardware', access: 'Dostępność', form: 'Formularz', faq: 'Pytania i odpowiedzi', security: 'Bezpieczeństwo', about: 'O projekcie' },
    up: 'zob. Meshtastic',
    copy: 'KOPIUJ', copied: 'SKOPIOWANO',
    pinCols: ['Element', 'Sygnał', 'Pin ESP32-S3', 'Do czego służy'],
    bomCols: ["Część", "Przykład", "Uwagi", "Gdzie kupić"],
    shopNote: "Linki prowadzą do wyszukiwarek sklepów i nie są rekomendacjami. Przed zamówieniem sprawdź dostępność, cenę i to, czy jest to wersja 868 MHz.",
    computeCols: ["Zestaw", "Sprzęt", "GPU / akcelerator", "Co robi", "Pobór mocy"],
    board: {
      aria: "Schemat pinów ESP32-S3-DevKitC-1 z GPIO dla wyświetlacza e-paper, radia SX1262, pomiaru baterii i dodatków",
      sub: "połączenia DIY · najedź na grupę lub pin",
      v33: "3V3 → radio, e-paper",
      gnd: "GND (wspólna)",
      groups: {
        epaper: ["Wyświetlacz e-paper", "SPI + DC, RST, BUSY · GPIO2–7"],
        radio: ["Radio LoRa SX1262", "SPI + NRST, BUSY, DIO1 · GPIO8–14"],
        power: ["Zasilanie 3,3 V", "z LDO, nigdy 5 V"],
        gnd: ["Masa", "wspólna dla wszystkich modułów"],
        battery: ["Pomiar baterii", "dzielnik 100k/100k · GPIO1"],
        addon: ["Dodatki dostępności", "I²C 17/18 · haptyka 21 · łącze szeregowe opaski 15/16"],
        ui: ["Przycisk BOOT", "już na płytce · GPIO0"],
      },
      note: "Kolejność pinów jak w ESP32-S3-DevKitC-1 v1.1. Przed lutowaniem sprawdź nadruk na swojej płytce. Schemat jest dla osób, które budują lub naprawiają własny węzeł.",
    },
    demo: {
      translate: "Automatyczne tłumaczenie", modes: ["Brak · oryginał PL", "Języki odbiorców", "Wszystkie języki"],
      packets: "{n} B · {p} pakiety", autoTag: "auto",
      trNote: "Tłumaczenie powstaje w centrum przed wysłaniem, bo podczas blackoutu węzły nie mają internetu.",
      nodeScreen: "Ekran węzła", nodeLang: "Język ekranu", nodeHint: "Najedź na węzeł lub go stuknij, aby zobaczyć jego ekran.",
      langNames: { cs: "Čeština", pl: "Polski", en: "English" }, nodeOff: "wyłączony",
      who: "Centrum kryzysowe · Cieszyn", outgoing: "Wychodzący alert", fits: "{n} B · mieści się w jednym pakiecie",
      channelLine: "Kanał OLZA · AES-256 · EU868", preset: "Preset LongFast · hop limit",
      routeCell: "SMS / cell broadcast", routeMesh: "Meshtastic mesh",
      mapLabel: "Mapa Cieszyna i Czeskiego Cieszyna z węzłami mesh po obu stronach Olzy",
      riverLabel: "Olza · granica",
      legend: ["dom · alert odebrany", "dom · czeka", "router na wzniesieniu", "stacja BTS", "przekaźnik wiejski"],
      replay: "Odtwórz ponownie", resend: "Wyślij ponownie przez mesh", hopLimit: "Hop limit", speed: "Prędkość", speeds: ["Wolno", "Normalnie", "Szybko"],
      restore: "Przywróć wszystkie węzły", hint: "Kliknij router lub nazwany dom, aby go wyłączyć. Potem wyślij alert ponownie.", base: "stacja bazowa",
      statsLabel: "Podsumowanie dostarczenia", stats: ["Sieć komórkowa", "Gospodarstwa", "Maks. skoków", "Transmisje", "Czas dostarczenia"],
      nodes: { hq: "Centrum kryzysowe", hospital: "Szpital", roof: "Dach Těšín" },
      tipHq: "Centrum kryzysowe: nadaje i trasuje (ROUTER, maszt na dachu)", tipNode: "{name} ({c}) · {role} · kliknij, aby wyłączyć / włączyć",
      router: "router na wzniesieniu (ROUTER)", household: "węzeł domowy (CLIENT_MUTE)", local: "przekaźnik wiejski (lokalna antena, CLIENT)",
      pills: { waiting: "czeka", sending: "wysyła", failed: "błąd", delivered: "dostarczono {r}/{t}" },
      phases: { normal: "SIEĆ DZIAŁA", blackout: "BLACKOUT · OBA BRZEGI", drained: "BATERIE BTS ROZŁADOWANE", cell: "ALERT PRZEZ SIEĆ KOMÓRKOWĄ", mesh: "MESHTASTIC · STEROWANY FLOODING", done: "ALERT DOSTARCZONY PRZEZ MESH" },
      log: {
        grid: "Sieć działa · 3 stacje BTS zasilane z sieci",
        meshReady: "Mesh: {r} routery na wzniesieniach + {n} węzłów domowych na baterii/solarze, kanał OLZA",
        lost: "Brak prądu w Cieszynie i Czeskim Cieszynie",
        battery: "Stacje BTS przeszły na baterie zapasowe",
        depleted: "{t}: bateria rozładowana, stacja offline",
        sms: "SMS / cell broadcast → bramki operatorów",
        noCell: "Żadna stacja nie jest osiągalna · 0 mieszkańców powiadomionych",
        switching: "Przełączam na stację bazową Meshtastic…",
        resend: "──── ponowne wysłanie przez mesh ────",
        translate: "Automatyczne tłumaczenie {from} → {to}",
        tx: "TX alert id=0x4F1A · {b} B · {p} pkt · hop_limit={h} · kanał OLZA",
        ack: "niejawne ACK · {from} przekazał nasz pakiet",
        quiet: "{n}: {from} przekazał go pierwszy, milczy",
        rx: "{n} ({c}) rx skok {hop} · SNR {snr} dB · przekazanie za {ms} ms",
        rxLimit: "{n} ({c}) rx skok {hop} · SNR {snr} dB · hop limit 0, nie przekazuje",
        rxHomes: "{k} gospodarstw słyszy {from} bezpośrednio · skok {hop} · CLIENT_MUTE, bez przekazywania",
        all: "Dostarczono do wszystkich {t} gospodarstw · transmisje łącznie: {tx} · przekaźniki, które milczały: {q}",
        missed: "Nie dotarło: {n} gospodarstw · nazwane: {list}", offCount: " ({n} wyłączonych)",
        tip: "Wskazówka: włącz router z powrotem albo dodaj drugie wzniesienie pokrywające te same ulice i wyślij alert ponownie.",
      },
    },
    verify: {
      waiting: 'czekam na pliki: {n}/3',
      hash: 'SHA-512 firmware\'u zgadza się z manifestem', noHash: 'Manifest nie ma SHA-512. Wydań do 0.0.4-dev nie da się tu zweryfikować.', sig: 'Podpis', sigOk: 'ważny dla klucza wydawcy', sigBad: 'NIEWAŻNY lub brak',
      fp: 'Odcisk klucza wydawcy', meta: 'Wydanie', error: 'Nie można zweryfikować',
      pass: 'PASS · autentyczne wydanie', fail: 'FAIL · nie wgrywaj', test: 'TEST · autentyczne, ale nie wdrażaj',
      testNote: 'Ten plik naprawdę opublikował ten projekt, ale to tylko kompilacja testowa. Testowy firmware ufa kluczowi deweloperskiemu, który jest publiczny, więc fałszywe ostrzeżenie dla niego może podpisać każdy. Nie wgrywaj go na węzeł dla gospodarstwa domowego.',
      compare: 'Porównaj powyższe odciski kluczy z odciskami opublikowanymi gdzie indziej, w README na GitHubie lub na wydrukowanej karcie. Jeśli się różnią, nie ufaj wynikowi PASS.',
    },
    releases: { testOnly: '<b>Na razie tylko wydania testowe.</b> Nie były sprawdzone na sprzęcie i nie są przeznaczone do wdrożenia.', board: 'Płytka', commit: 'Commit upstream', built: 'Zbudowano', algs: 'Algorytmy podpisu', file: 'Plik', size: 'Rozmiar', verify: 'Zweryfikuj to wydanie', none: 'Brak wydań.', noHash: 'brak, starsze wydanie' },
    ask: { place: { cz: ['Kraj (region)', 'Okres (powiat)', 'Obec (gmina)'], pl: ['Województwo', 'Powiat', 'Gmina'], pick: 'Wybierz…', failed: 'Nie udało się wczytać listy gmin. Odśwież stronę albo wybierz pytanie ogólne.' }, tooShort: 'Napisz proszę trochę więcej, co najmniej 10 znaków.', opened: 'W nowej karcie otworzył się formularz na GitHubie. Wyślij go tam. Po zatwierdzeniu pytanie zostanie przetłumaczone i pojawi się w kanale poniżej.' },
    channel: { answered: 'odpowiedziano', pending: 'czeka na odpowiedź', authority: 'Odpowiedź', translatedFrom: 'przetłumaczono z', empty: 'Nie ma jeszcze żadnych pytań.' },
    footer: DISCLAIMER + '<p><a href="#/crisis">72 godziny i blackout: co robić przy braku prądu</a></p>' + `<p class="stamp">Strona nie używa cookies, nikogo nie śledzi i nie pobiera niczego od stron trzecich. Firmware weryfikuje bezpośrednio w twojej przeglądarce. <a href="{{REPO}}">Kod źródłowy jest na GitHubie</a>, sprzęt ma licencję CERN-OHL-S-2.0, a firmware GPL-3.0.</p>`,
  },

  pages: {
    crisis: `
<h1>Blackout i pierwsze 72 godziny: co robić przy braku prądu</h1>
<p class="lede">Rozległa awaria prądu może zatrzymać także wodę, ogrzewanie, telefony komórkowe i internet. Rządy Polski i Czech radzą przygotować dom na pierwsze trzy dni. Poniższy przegląd opiera się na polskim <a href="https://www.gov.pl/web/poradnikbezpieczenstwa" rel="noopener">Poradniku bezpieczeństwa</a> i czeskim poradniku <a href="https://www.72h.gov.cz/cs" rel="noopener">72 hodin</a>.</p>
<div class="callout bad"><p><b>Zagrożone jest życie lub zdrowie? Od razu dzwoń pod 112.</b> Zasada 72 godzin dotyczy tylko sytuacji, w których nikomu nie grozi bezpośrednie niebezpieczeństwo.</p></div>

<h2 id="zapasy">Co przygotować na 72 godziny</h2>
<ul>
  <li><b>Woda:</b> polski poradnik zaleca 3 litry dziennie na osobę, czyli 9 litrów na trzy dni.</li>
  <li><b>Jedzenie</b>, którego nie trzeba gotować ani podgrzewać.</li>
  <li><b>Radio na baterie</b>, zapasowe baterie i naładowany powerbank.</li>
  <li><b>Gotówka</b> w monetach i drobnych banknotach. Karty i bankomaty nie będą działać.</li>
  <li><b>Ciepłe ubrania i koce</b> dla wszystkich domowników.</li>
  <li><b>Ważne numery telefonów</b> zapisane na papierze.</li>
</ul>

<h2 id="awaria">Co robić, gdy zabraknie prądu</h2>
<ol>
  <li>Sprawdź bezpieczniki i zobacz, czy sąsiedzi mają światło.</li>
  <li>Odłącz urządzenia, najprościej wyłącznikiem głównym.</li>
  <li>Włącz radio na baterie i słuchaj komunikatów służb.</li>
  <li>Dzwoń tylko wtedy, gdy musisz. Przeciążona sieć utrudnia pracę także ratownikom.</li>
  <li>Utrzymuj ciepło w jednym pokoju i zamknij drzwi do pozostałych.</li>
  <li>Nie zbliżaj się do zerwanych przewodów. Zgłoś je gminie lub dostawcy prądu.</li>
  <li>Gdy prąd wróci, sprawdź kuchenkę, inne urządzenia oraz jedzenie w lodówce i zamrażarce.</li>
</ol>

<h2 id="komunikacja">Skąd brać informacje bez internetu i zasięgu</h2>
<p>Stacje komórkowe mają ograniczone baterie zapasowe. Gdy prądu nie ma na dużym obszarze, po pewnym czasie mogą przestać działać rozmowy i internet. Zostają radio na baterie, syreny i komunikaty gminy.</p>
<p>Na taką sytuację powstaje <a href="#/home">Holdline</a>, projekt sieci radiowej, w której każdy dom ma mały solarny węzeł z ekranem. Zarządzanie kryzysowe gminy wysyła wiadomość, na przykład gdzie stoi cysterna z wodą, a węzły przekazują ją sobie bez prądu z sieci, bez operatora i bez internetu. Jak to działa, pokazuje <a href="#/demo">symulacja blackoutu</a>.</p>
<div class="callout"><p>Holdline to niezależna propozycja projektu. Nie jest częścią żadnej kampanii rządowej, żaden urząd go nie zatwierdził i nie zastępuje zapasów ani radia.</p></div>

<h2 id="pytania">Częste pytania</h2>
<details class="qa" open><summary>Dlaczego właśnie 72 godziny?</summary><div><p>Chodzi o pierwsze trzy dni kryzysu. Jeśli domy poradzą sobie wtedy same, służby mogą zająć się ludźmi w bezpośrednim niebezpieczeństwie.</p></div></details>
<details class="qa"><summary>Ile wody potrzebuję na 72 godziny?</summary><div><p>Według polskiego poradnika rządowego 3 litry dziennie na osobę, czyli 9 litrów na trzy dni.</p></div></details>
<details class="qa"><summary>Czy podczas blackoutu działa telefon i internet?</summary><div><p>Na początku być może tak, ale nie licz na to. Stacje komórkowe mają ograniczone baterie zapasowe i przy awarii na dużym obszarze mogą przestać działać.</p></div></details>
<details class="qa"><summary>Jak gmina może ostrzec mieszkańców bez prądu i internetu?</summary><div><p>Syrenami, jeśli mają zasilanie zapasowe, i przez radio. Inną możliwością jest sieć radiowa LoRa z własnym zasilaniem solarnym, którą proponuje Holdline. Dostarcza też tekst, do którego można wrócić.</p></div></details>

<h2 id="zrodla">Źródła</h2>
<p>Rząd RP: <a href="https://www.gov.pl/web/poradnikbezpieczenstwa" rel="noopener">Poradnik bezpieczeństwa</a>. Czeskie Ministerstwo Spraw Wewnętrznych: <a href="https://www.72h.gov.cz/cs/bez-elektriny" rel="noopener">brak prądu</a>, <a href="https://www.72h.gov.cz/cs/informace-komunikace" rel="noopener">informacje i komunikacja</a> (po czesku). Sprawdzono 24.12.2026. Jeśli zalecenia się różnią, stosuj się do stron rządowych.</p>
`,
    about: `
<h1>O projekcie Holdline</h1>

<h2>Kto stoi za Holdline</h2>
<div class="founder">
  <img src="/founder.jpg" alt="Matej Petrík" width="480" height="600" loading="lazy">
  <div>
    <p><b>Matej Petrík</b>, Founder</p>
    <p>Techniką interesuje się od dzieciństwa, a bezpieczeństwem zajął się po wybuchu wojny w Ukrainie. Holdline połączył jedno z drugim.</p>
    <p>Jest studentem studiów regionalnych (teritoriální studia) na Wydziale Nauk Społecznych Uniwersytetu Karola, studiuje też politykę bezpieczeństwa w CEVRO w Pradze. W Urzędzie Rządu Republiki Czeskiej zajmował się agendą bezpieczeństwa u ministra ds. europejskich. Ma czeskie uprawnienia elektrotechniczne według §&nbsp;6.</p>
    <p>Jest absolwentem programów YPALA i Nexteria, organizował publiczne debaty o bezpieczeństwie i uczestniczył w programie Svět 2.0.</p>
    <p>Holdline powstał na hackathonie w ramach Cross-Border Dialogue w Czeskim Cieszynie, prowadzonym przez <a href="https://www.informedsociety.cz/" rel="noopener">Centrum na rzecz Poinformowanego Społeczeństwa</a> (Centrum pro informovanou společnost). Od tego czasu Matej rozwija projekt. Dzięki niemu gospodarstwa domowe w gminie mają dostawać ostrzeżenia i kontaktować się z zarządzaniem kryzysowym także wtedy, gdy zabraknie prądu, sieci komórkowej i internetu.</p>
    <p><b>Kontakt:</b> <a href="mailto:founder@holdline.cz">founder@holdline.cz</a> · <a href="https://www.linkedin.com/in/matejpetrik" rel="noopener">LinkedIn</a> · <a href="https://threema.id/NU8HBND2" rel="noopener">Threema</a></p>
  </div>
</div>`,

    home: `
<section class="hero">
  <div>
    <p class="eyebrow">open hardware · off-grid · ESP32-S3 + E-Ink</p>
    <h1>Solarny węzeł mesh, który zbudujesz w domu</h1>
    <p class="lede">Gdy nie ma prądu, sieci komórkowej ani internetu, mały węzeł z ekranem E-Ink pokazuje domownikom ostrzeżenia od zarządzania kryzysowego. Węzły przekazują sobie wiadomości przez radio LoRa i działają na firmwarze <a href="https://meshtastic.org" rel="noopener">Meshtastic</a>. Według propozycji gospodarstwa domowe dostawałyby je od państwa już złożone. Schematy są otwarte, więc węzeł można też zbudować samodzielnie. Dla osób głuchych, niewidomych i głuchoniewidomych zaprojektowano dodatki, na przykład klawiaturę brajlowską i opaskę haptyczną. Autentyczność firmware'u sprawdzisz w przeglądarce przed wgraniem.</p>
    <div class="cta">
      <a class="btn primary" href="#/demo">Zobacz, jak działa podczas blackoutu →</a>
      <a class="btn" href="#/hardware#pins">Zbuduj własny węzeł</a>
      <a class="btn" href="#/faq">Pytania i odpowiedzi</a>
      <a class="btn" href="#/access">Dostępność</a>
    </div>
  </div>
  {{DEVICE}}
</section>

<div class="grid">
  <div class="card"><div class="feature-icon">⌁</div><span class="num">01</span><h3>Wiadomości bez internetu</h3><p>Węzły tworzą sieć LoRa i przekazują sobie wiadomość jeden drugiemu. Nie potrzebują do tego internetu, kart SIM ani sieci komórkowej. Obsługiwane płytki są na stronie <a href="#/hardware#boards">Sprzęt</a>.</p></div>
  <div class="card"><div class="feature-icon">▤</div><span class="num">02</span><h3>Energooszczędny E-Ink</h3><p>E-Ink utrzymuje ostatni obraz także bez prądu, więc wiadomość da się przeczytać nawet po rozładowaniu baterii. Układ pinów jest na stronie <a href="#/hardware#pins">Sprzęt</a>.</p></div>
  <div class="card"><div class="feature-icon">✓</div><span class="num">03</span><h3>Weryfikowalny firmware</h3><p>Każde wydanie ma manifest z hashami SHA-512, podpisany postkwantowym algorytmem ML-DSA-65 (FIPS 204) oraz algorytmem Ed25519. Ważny podpis dowodzi, że plik pochodzi od wydawcy. Nie oznacza, że zatwierdził go jakiś urząd.</p></div>
  <a class="card" href="#/solar"><div class="feature-icon">☀</div><span class="num">04</span><h3>Działa na słońce</h3><p>Panel 2–6 W i jedno ogniwo 18650 utrzymają węzeł w pracy w nocy i w pochmurne dni. →</p></a>
  <a class="card" href="#/hardware#pins"><div class="feature-icon">⚒</div><span class="num">05</span><h3>Gotowy albo własnej budowy</h3><p>W proponowanym modelu węzeł przychodzi złożony, wystarczy podłączyć panel słoneczny i go zamontować. Schemat, pinout i lista części są publiczne dla osób, które chcą zbudować własny. →</p></a>
  <a class="card" href="#/access"><div class="feature-icon">⠿</div><span class="num">06</span><h3>Dodatki dla osób głuchych i niewidomych</h3><p>Do węzła zaprojektowano dodatki, na przykład klawiaturę brajlowską i opaskę haptyczną. One też są open source, więc można je zbudować samodzielnie. →</p></a>
</div>

<div class="cta"><a class="btn accent" href="#/firmware#verify">Zweryfikuj plik firmware'u</a><a class="btn" href="#/firmware#build">Skompiluj własny firmware</a><a class="btn" href="#/solar#lab">Kalkulatory nadawania i zasilania →</a></div>

<div class="two">
  <div>
    <h2>Weryfikacja firmware'u</h2>
    <p>Strona <a href="#/firmware#verify">Firmware</a> oblicza hash SHA-512 twojego <code>.bin</code>, porównuje go z manifestem i sprawdza podpisy ML-DSA-65 oraz Ed25519 kluczem publicznym wydawcy. Wszystko odbywa się w twojej przeglądarce. Pokazany odcisk klucza porównaj potem z odciskiem w repozytorium na GitHubie lub na wydrukowanej karcie. Szczegóły są na stronie <a href="#/security">Bezpieczeństwo</a>.</p>
    <p>Firmware Holdline to Meshtastic z naszym modułem i zmianami. Jak go skompilować i wgrać na płytkę, opisuje strona <a href="#/firmware#flash">Firmware</a>, a szczegóły są w <a href="{{REPO}}/blob/main/firmware/README.md" rel="noopener">repozytorium Holdline</a>.</p>
  </div>
  <div>
    <h2>Pytania i odpowiedzi</h2>
    <p>Pytać można po polsku, czesku lub angielsku. Zatwierdzone pytanie jest automatycznie tłumaczone na wszystkie trzy języki i publikowane razem z odpowiedzią w kanale tylko do odczytu. Docelowo ma odpowiadać sztab kryzysowy gminy. Na razie żadna gmina nie dołączyła, więc odpowiada opiekun projektu.</p>
    <p>Użytkownicy nie mogą tu pisać do siebie nawzajem, więc w kanale są tylko pytania i odpowiedzi. <a href="#/faq#ask">Zadaj pytanie →</a></p>
  </div>
</div>`,


    demo: `
<p class="eyebrow">symulacja · Cieszyn (PL) / Český Těšín (CZ)</p>
<h1>Blackout nad Olzą</h1>
<p class="lede">Na obu brzegach rzeki nie ma prądu. Stacje komórkowe wytrzymują na bateriach kilka godzin, potem milkną. Centrum kryzysowe w Cieszynie musi przekazać około 300 gospodarstwom w obu krajach, gdzie jest woda i ładowanie. Symulacja pokazuje, jak alert zawodzi w sieci komórkowej, a potem dociera do każdego domu przez mesh: z masztu na dachu centrum kryzysowego, z wysokiego dachu w Czeskim Cieszynie i z wieży ciśnień w Mnisztwie.</p>
<div id="sim"></div>

<div class="two">
  <div class="card"><h2>Dlaczego telefony milkną</h2>
    <p>Stacja bazowa potrzebuje prądu z sieci i działającego łącza do sieci szkieletowej. Większość ma baterie na kilka godzin. Przy długim blackoucie w całym regionie stacje wypadają jedna po drugiej, a wtedy SMS-y i cell broadcast nie mają którędy przejść.</p>
    <p>Granica dodaje kolejny problem. Każdy kraj ostrzega przez własnych operatorów, więc mieszkaniec Czeskiego Cieszyna z czeską kartą SIM może w ogóle nie dostać alertu polskiego urzędu, choć urząd jest kilkaset metrów dalej, za mostem.</p></div>
  <div class="card"><h2>Dlaczego mesh działa dalej</h2>
    <p>Węzły Meshtastic to małe radia LoRa o minimalnym poborze prądu. Jedno ogniwo 18650 i <a href="#/solar">panel słoneczny</a> wielkości dłoni utrzymują je przez wiele dni. Nie potrzebują stacji, karty SIM ani operatora, a ekran E-Ink pokaże alert nawet bez telefonu.</p>
    <p>Polska i Czechy używają tego samego pasma EU868, które nie wymaga licencji, więc węzły na obu brzegach mogą być w jednym kanale.</p></div>
</div>

<h2>Jak rozchodzi się wiadomość</h2>
<ol class="steps">
  <li><h3>Centrum nadaje i przekazuje</h3><p>Węzeł centrum kryzysowego stoi na wysokim maszcie na dachu i działa jako router. Nadaje alert z hop limitem (domyślnie 3) i jednocześnie przekazuje ruch dla całej okolicy. Wszystkie węzły w zasięgu słyszą go w tej samej chwili. W mieście zasięg to zwykle 1–5 km, z wysokiego punktu znacznie więcej, a przy bezpośredniej widoczności łącza Meshtastic przekraczały 300 km. W symulacji samo centrum dociera bezpośrednio do 291 z 314 domów.</p></li>
  <li><h3>Wzniesienia wypełniają luki</h3><p>Dwa kolejne routery, na dachu w Czeskim Cieszynie i na wieży ciśnień w Mnisztwie, przekazują pakiet raz. Obejmują ulice, których antena centrum nie widzi, np. Mosty i Koňákov. Większość domów dostaje alert w jednym lub dwóch skokach, niezależnie od tego, czy miasto ma 30 domów, czy 3000.</p></li>
  <li><h3>Domy nie przekazują, przekaźniki wiejskie tak</h3><p>Zwykłe węzły domowe mają w symulacji rolę <code>CLIENT_MUTE</code>: odbierają i wyświetlają alert, ale nie nadają go dalej. Gdyby setki domów powtarzały każdy pakiet, zapchałyby wspólny kanał. Wsie na skraju mają jeden dom z lokalną anteną w zwykłej roli <code>CLIENT</code> (trójkąty na mapie). Czeka chwilę i przekazuje alert, chyba że wcześniej usłyszy, że zrobił to już router lub sąsiad.</p></li>
  <li><h3>Duplikaty są odrzucane</h3><p>Każdy pakiet ma ID. Węzeł, który już go widział, odrzuca kopię, więc dom w zasięgu centrum i routera pokaże alert tylko raz. Hop limit (maksymalnie 7) ogranicza, ile razy pakiet jest przekazywany. Nie ma związku z liczbą domów.</p></li>
  <li><h3>Centrum wie, że alert wyszedł</h3><p>Gdy usłyszy, że ktoś przekazał jego pakiet, traktuje to jako niejawne potwierdzenie.</p></li>
  <li><h3>Gdy jeden punkt zawiedzie</h3><p>Wyłącz dach w Czeskim Cieszynie i wyślij alert ponownie. Do Mostów i Koňákova i tak dotrze, skok po skoku przez przekaźniki w Stanislavicach i Koňákovie. Wyłącz też Stanislavice, a łańcuch się zerwie: 19 domów nie dostanie alertu. Przy wyłączonym dachu ustaw hop limit na 1, a bez alertu zostaną też domy wokół Koňákova. W prawdziwej gminie każda ulica powinna leżeć w co najmniej dwóch kręgach. Centrum potrzebuje własnego zasilania awaryjnego, bo jeśli przestanie działać, nic nie zostanie wysłane.</p></li>
  <li><h3>Język ekranu</h3><p>Każdy węzeł ma własny język ekranu: czeski, polski lub angielski. W symulacji najedź na węzeł i zmień język. Centrum kryzysowe pisze alert raz i wybiera, czy wyśle tylko oryginał, automatyczne tłumaczenia na języki odbiorców, czy wszystkie języki. Tłumaczenie powstaje w centrum przed wysłaniem, bo podczas blackoutu węzły nie mają internetu. Jeśli język węzła nie został wysłany, węzeł pokazuje oryginał. Każdy język to dodatkowe bajty, a powyżej 233 B alert dzieli się na kilka pakietów.</p></li>
</ol>

<h2>Sieć komórkowa i mesh podczas blackoutu</h2>
<div class="tbl-wrap"><table class="tbl"><thead><tr><th></th><th>Sieć komórkowa</th><th>Meshtastic mesh</th></tr></thead><tbody>
<tr><td>Potrzebuje prądu z sieci</td><td>Tak, baterie na godziny</td><td>Nie, bateria i solar na dni</td></tr>
<tr><td>Centralny punkt awarii</td><td>Stacje, łącza szkieletowe, rdzeń sieci</td><td>Tylko centrum kryzysowe, jeśli każdą ulicę pokrywają dwa wzniesienia</td></tr>
<tr><td>Przez granicę PL–CZ</td><td>Osobni operatorzy i systemy ostrzegania</td><td>Jeden wspólny kanał na obu brzegach</td></tr>
<tr><td>Pojemność</td><td>Głos, dane, wideo</td><td>Tylko krótki tekst, ok. 200 bajtów na wiadomość, wspólny czas antenowy</td></tr>
<tr><td>Przygotowanie</td><td>Telefon prawie każdy ma przy sobie</td><td>Węzły muszą być rozmieszczone, naładowane i w kanale jeszcze przed blackoutem, dlatego gospodarstwa dostawałyby je <a href="#/hardware#pins">już złożone</a></td></tr>
</tbody></table></div>
<p class="small">Mesh nie zastępuje syren, radia ani patroli od drzwi do drzwi. To dodatkowy kanał na czas, gdy inne przestaną działać. Osoby głuche i głuchoniewidome dostawałyby ten sam alert jako wibrację przez <a href="#/access">opaskę haptyczną</a>. Symulacja upraszcza zasięg i czasy, a pomija teren i kolizje pakietów. Położenie węzłów jest poglądowe.</p>`,
    hardware: `
<p class="eyebrow">open hardware</p>
<h1>Sprzęt: gotowy węzeł albo własna budowa</h1>
<p class="lede">W proponowanym modelu każde gospodarstwo domowe dostawałoby od państwa węzeł złożony, wgrany i przetestowany, więc nic nie trzeba by lutować. Holdline to na razie prototyp i żadne węzły nie są dostarczane. Schematy, pinout i lista części są publiczne, aby każdy mógł zbudować, naprawić lub ulepszyć węzeł w domu.</p>
<div class="toc"><a href="#/hardware#box">Zawartość pudełka</a><a href="#/hardware#paths">Trzy drogi do węzła</a><a href="#/hardware#boards">Płytki kandydujące</a><a href="#/hardware#heltec-pins">Pinout płytki Heltec</a><a href="#/hardware#pins">Pinout zestawu DIY</a><a href="#/hardware#bom">Części i gdzie kupić</a><a href="#/hardware#connect">Podłączenie własnego węzła</a><a href="#/hardware#sign">Język migowy: części</a></div>

<h2 id="box">Co przyszłoby w pudełku</h2>
<div class="two">
  <div>
    <ul>
      <li>Złożony węzeł w obudowie IP65: płytka, radio LoRa, ekran E-Ink, bateria, ładowarka i regulator. Wszystko jest połączone i zlutowane, wgrany jest <a href="#/firmware#verify">zweryfikowany firmware</a>, a region <code>EU_868</code> i kanał sieci są ustawione.</li>
      <li>Antena z przykręcanym złączem SMA.</li>
      <li>Panel słoneczny z wtyczką, której nie da się włożyć odwrotnie.</li>
      <li>Uchwyt montażowy i drukowana skrócona instrukcja, na życzenie w brajlu lub dużym drukiem.</li>
    </ul>
  </div>
  <ol class="steps">
    <li><h3>Przykręć antenę</h3><p>Zawsze jako pierwszą, zanim węzeł dostanie zasilanie.</p></li>
    <li><h3>Podłącz panel słoneczny</h3><p>Niczego więcej nie trzeba podłączać i nie potrzeba narzędzi.</p></li>
    <li><h3>Zamontuj wysoko, panelem na południe</h3><p>Na parapecie, balkonie lub dachu. Najważniejsza jest wysokość.</p></li>
    <li><h3>Spójrz na ekran</h3><p>Pokaże „Brak aktualnych wiadomości.” albo ostatnie ostrzeżenie.</p></li>
  </ol>
</div>

<h2 id="paths">Trzy drogi do węzła</h2>
<div class="grid">
  <div class="card"><span class="num">A · DOMYŚLNIE</span><h3>Złożony węzeł</h3><p>W proponowanym modelu dostałby go każdy zarejestrowany adres, bez lutowania. Terminy dostaw operator sieci publikowałby w <a href="#/faq#channel">kanale tylko do odczytu</a>.</p></div>
  <a class="card" href="#/hardware#pins"><span class="num">B · OPCJONALNIE</span><h3>Własna budowa</h3><p>Pinout, listę części i sposób podłączenia znajdziesz poniżej. →</p></a>
  <a class="card" href="#/access"><span class="num">C</span><h3>Osoby głuche, niewidome, głuchoniewidome</h3><p>Złożony węzeł z potrzebnymi dodatkami. Przy rejestracji można by też poprosić o dostawę i konfigurację przez technika. →</p></a>
</div>

<h2 id="boards">Płytki ESP32-S3 z wyświetlaczem E-Ink</h2>
<p>Węzeł jest zaprojektowany na płytkę ESP32-S3 z wyświetlaczem E-Ink (e-papier), który pokazuje wiadomości i telemetrię przy minimalnym poborze prądu. Jeśli chcesz połączyć wszystko samodzielnie, zobacz <a href="#/hardware#pins">zestaw DIY</a>.</p>
<div class="callout warn"><p>Firmware Holdline kompilujemy tylko dla płytek z tabeli i jeszcze nie działał na sprzęcie. Heltec Wireless Paper kup w wersji V1.1 lub nowszej. Starsza V1.0 ma inny wyświetlacz, którego firmware nie obsługuje. Płytkę i antenę wybierz na pasmo 868 MHz.</p></div>

<h3>Płytki kandydujące</h3>
<div class="tbl-wrap"><table class="tbl"><thead><tr><th>Płytka</th><th>Env</th><th>Wyświetlacz</th><th>Radio LoRa</th><th>Status</th></tr></thead><tbody>
<tr><td><b>Heltec Wireless Paper</b></td><td><code>heltec-wireless-paper</code></td><td>2,13″</td><td>SX1262</td><td>kandydat · płytka referencyjna strony</td></tr>
<tr><td><b>Heltec Vision Master E213</b></td><td><code>heltec-vision-master-e213</code></td><td>2,13″</td><td>SX1262</td><td>kandydat</td></tr>
<tr><td><b>Heltec Vision Master E290</b></td><td><code>heltec-vision-master-e290</code></td><td>2,9″</td><td>SX1262</td><td>kandydat</td></tr>
<tr><td><b>DIY: ESP32-S3-DevKitC-1 + SX1262 + e-papier</b></td><td><code>diy-s3-eink</code></td><td>2,13″ SPI</td><td>moduł SX1262</td><td>open hardware · <a href="#/hardware#pins">instrukcja</a></td></tr>
</tbody></table></div>

<h3 id="heltec-pins">Heltec Wireless Paper: pinout</h3>
<p>Wszystko jest już połączone na płytce. Tabela przydaje się przy debugowaniu, podłączaniu dodatków i czytaniu pliku wariantu. Źródło: <code>variants/esp32s3/heltec_wireless_paper/variant.h</code> ({{UP}}).</p>
{{PINS_HELTEC}}
<p class="small">To, które GPIO są wolne dla dodatków (klawiatura brajlowska, opaska haptyczna), zależy od rewizji płytki. Zanim cokolwiek podłączysz, sprawdź opis złącza na płytce i plik wariantu.</p>

<h3>Jak sprawdzić płytkę</h3>
<ol>
  <li>W repozytorium Holdline otwórz <a href="{{REPO}}/blob/main/firmware/household/platformio/holdline.ini" rel="noopener"><code>holdline.ini</code></a> i znajdź sekcję <code>[env:holdline-…]</code> dla swojej płytki.</li>
  <li>Sprawdź wyświetlacz i piny. Płytka DIY ma definicję w katalogu <a href="{{REPO}}/tree/main/firmware/household/variants/diy_s3_eink" rel="noopener"><code>firmware/household/variants/diy_s3_eink</code></a>. Płytki Heltec przejmujemy z Meshtastic w wersji zapisanej w pliku <a href="{{REPO}}/blob/main/firmware/household/UPSTREAM" rel="noopener"><code>UPSTREAM</code></a>.</li>
  <li>Porównaj je z opisem na płytce i z <a href="https://meshtastic.org/docs/hardware/devices/" rel="noopener">opisem urządzeń w dokumentacji Meshtastic</a>.</li>
</ol>

<h2 id="pins">Pinout zestawu DIY (ESP32-S3-DevKitC-1)</h2>
<p>Pinout jest potrzebny tylko przy samodzielnej budowie lub naprawie węzła. Dostarczane węzły byłyby połączone tak samo.</p>
<p>Tabela pokazuje, jak podłączyć moduł SX1262 i moduł e-papieru SPI do płytki ESP32-S3-DevKitC-1. Numery GPIO odpowiadają płytce Heltec Wireless Paper. Definicja dla firmware'u jest w repozytorium w <a href="{{REPO}}/blob/main/firmware/household/variants/diy_s3_eink/variant.h" rel="noopener"><code>firmware/household/variants/diy_s3_eink/variant.h</code></a> i zakłada wyświetlacz 2,13″ (250 × 122, sterownik SSD1680).</p>
{{BOARD}}
{{PINS_DIY}}
<div class="callout warn"><p><b>Zanim włączysz zasilanie,</b> podłącz antenę. Radio i wyświetlacz zasilaj napięciem <b>3,3 V</b>, nigdy 5 V. Sprawdź, czy wszystkie moduły mają wspólną masę (GND). Nie zasilaj pinu 3V3 z regulatora przy podłączonym USB, chyba że płytka ma zabezpieczenie. Przy wgrywaniu odłącz baterię.</p></div>
<p>Podłączenie zasilania: <a href="#/solar#power">Solar → łańcuch zasilania</a>.</p>

<h2 id="bom">Części i gdzie je kupić</h2>
{{BOM}}
<p>Pliki projektowe są w <a href="{{REPO}}">repozytorium</a> w katalogu <code>hardware/</code>, a definicja płytki dla firmware'u w katalogu <code>firmware/household/variants/diy_s3_eink/</code>. Sprzęt ma licencję CERN-OHL-S-2.0, a firmware GPL-3.0, tak jak Meshtastic. Części do dodatków: <a href="#/access#build">Dostępność → własna budowa</a>.</p>

<h2 id="sign">Ekran z językiem migowym: części i gdzie kupić</h2>
<p>Dla osób Głuchych, których pierwszym językiem jest język migowy, hub ma pokazywać wiadomości w języku migowym. Działa na tym samym NVIDIA Jetson Orin Nano co napisy na żywo, więc do huba nasłuchowego wystarczy dołożyć ekran, akumulator i przycisk. System jest normalnie wyłączony. Gdy przychodzi wiadomość, opaska wibruje na znak, że trzeba go włączyć. Szczegóły: <a href="#/access#sign">Dostępność → wiadomości w języku migowym</a>.</p>
{{BOM_SIGN}}
<p class="small">W proponowanym modelu ekran z językiem migowym, złożony i skonfigurowany, dostałby od państwa każdy, kto go potrzebuje.</p>

<h2 id="connect">Podłączenie własnego węzła</h2>
<p class="small">Te kroki dotyczą węzłów zbudowanych samodzielnie. Dostarczane węzły byłyby już skonfigurowane.</p>
<ol class="steps">
  <li><h3>Wgraj firmware Holdline</h3><p>Kroki są na stronie <a href="#/firmware#flash">Firmware</a>. Pasmo EU 868 MHz, które obowiązuje w Polsce i w Czechach, jest w nim ustawione na stałe.</p></li>
  <li><h3>Sprawdź, czy węzeł działa</h3><p>Ekran pokaże „Unit is not activated”, po polsku „Urządzenie nie jest aktywowane”. Język zmienisz przyciskiem na węźle albo w <a href="{{REPO}}/releases" rel="noopener">aplikacji Holdline</a>, która łączy się z nim przez Bluetooth.</p></li>
  <li><h3>Węzeł aktywuje centrum kryzysowe</h3><p>Kanał i klucze sieci wgra do niego kablem. Do tego czasu węzeł niczego nie nadaje i nie pokazuje ostrzeżeń. Żadne centrum jeszcze nie działa, bo Holdline jest na razie propozycją.</p></li>
</ol>`,

    firmware: `
<p class="eyebrow">firmware</p>
<h1>Firmware: pobieranie, weryfikacja i własna kompilacja</h1>
<p class="lede">Pobierz pliki dla swojej płytki i sprawdź, czy nikt ich nie zmienił. Jeśli nie chcesz ufać gotowej binarce, skompiluj firmware ze źródeł według kroków poniżej.</p>
<div class="toc"><a href="#/firmware#releases">Pobierz firmware</a><a href="#/firmware#verify">Zweryfikuj plik firmware'u</a><a href="#/firmware#flash">Pierwsze wgranie kablem</a><a href="#/firmware#build">Skompiluj własny firmware</a></div>

<h2 id="releases">Pobieranie firmware'u</h2>
<p>Wybierz swoją płytkę i pobierz obraz firmware'u, <code>manifest.json</code> i <code>manifest.sig</code>. Potem <a href="#/firmware#verify">zweryfikuj je poniżej</a>.</p>
<ul>
  <li><code>firmware.bin</code> to aktualizacja dla węzła, na którym Holdline już działa.</li>
  <li><code>firmware.factory.bin</code> to pełny obraz do <a href="#/firmware#flash">pierwszego wgrania</a> na nową płytkę. Wydania do 0.0.4-dev włącznie go nie mają.</li>
</ul>
<div id="rel-list"><p>…</p></div>

<h2 id="verify">Weryfikacja firmware'u</h2>
<p>Upuść tutaj trzy pliki wydania. Sprawdzenie odbywa się w twojej przeglądarce za pomocą WebCrypto i dołączonej biblioteki postkwantowej. Żaden plik nie jest nigdzie wysyłany.</p>
<p>Wydania są podpisane postkwantowym algorytmem ML-DSA-65 (FIPS 204), standaryzowanym przez NIST, oraz algorytmem Ed25519 jako hybrydowym zabezpieczeniem. Ważny podpis oznacza, że wydanie pochodzi od wydawcy tej strony. <b>Nie</b> oznacza, że zatwierdził je rząd lub inny organ.</p>
<div class="drops">
  <label class="drop" data-kind="bin"><b>firmware.bin</b><span class="small">lub firmware.factory.bin</span><span class="fname">upuść plik lub kliknij</span><input type="file" accept=".bin,application/octet-stream"></label>
  <label class="drop" data-kind="manifest"><b>manifest.json</b><span class="small">zawiera hash pliku</span><span class="fname">upuść plik lub kliknij</span><input type="file" accept=".json,application/json"></label>
  <label class="drop" data-kind="sig"><b>manifest.sig</b><span class="small">{ "ML-DSA-65": "…", "Ed25519": "…" }</span><span class="fname">upuść plik lub kliknij</span><input type="file"></label>
</div>
<div class="cta" style="margin-top:0"><button class="btn" id="v-try" type="button">Wypróbuj na najnowszym wydaniu</button><button class="btn" id="v-reset" type="button">Reset</button><span class="small" id="v-status" style="align-self:center">czekam na pliki: 0/3</span></div>
<div id="v-result" aria-live="polite"></div>

<h2 id="flash">Pierwsze wgranie kablem</h2>
<p>Na nową płytkę firmware wgrywa się za pierwszym razem przez USB, jako pełny obraz z końcówką <code>.factory.bin</code>. Z samym <code>firmware.bin</code> pusta płytka nie wystartuje.</p>
<ol class="steps">
  <li><h3>Pobierz i zweryfikuj obraz dla swojej płytki</h3><p>Na <a href="#/firmware#releases">liście wydań</a> otwórz swoją płytkę, pobierz <code>firmware.factory.bin</code>, <code>manifest.json</code> i <code>manifest.sig</code>, a potem <a href="#/firmware#verify">zweryfikuj je</a>. Wydania do 0.0.4-dev włącznie nie mają tego obrazu. W ich przypadku <a href="#/firmware#build">skompiluj go samodzielnie</a>.</p></li>
  <li><h3>Podłącz antenę i USB</h3><p><b>Najpierw antena.</b> Nadawanie bez niej może zniszczyć radio. Na czas wgrywania odłącz baterię. W ESP32-S3-DevKitC-1 użyj złącza z opisem UART.</p></li>
  <li><h3>Wgraj obraz pod adres 0x0</h3><p>Najprościej użyć <a href="https://espressif.github.io/esptool-js/" rel="noopener">narzędzia internetowego Espressif</a>, producenta układu. Otwórz je w przeglądarce Chrome lub Edge, wybierz plik i jako adres wpisz <code>0x0</code>.</p><p>W wierszu poleceń użyj <a href="https://docs.espressif.com/projects/esptool/en/latest/esp32s3/installation.html" rel="noopener">esptool</a> w katalogu z obrazem:</p><pre><code>esptool --chip esp32s3 write-flash 0x0 firmware.factory.bin</code></pre><p>Jeśli narzędzie nie połączy się z płytką, przytrzymaj przycisk BOOT (na płytkach Heltec PRG) i krótko naciśnij RST.</p></li>
  <li><h3>Spójrz na ekran</h3><p>Po restarcie pokaże „Unit is not activated”. Co dalej, opisuje <a href="#/hardware#connect">Podłączenie własnego węzła</a>.</p></li>
</ol>

<h2 id="build">Własna kompilacja firmware'u</h2>
<p>Własna kompilacja to najsilniejsza forma weryfikacji, bo kompilujesz dokładnie wskazany commit i nie musisz ufać gotowej binarce. Firmware Holdline to Meshtastic w ustalonej wersji z naszym modułem i zmianami. Kod źródłowy Meshtastic skrypt pobierze sam. Zwykły Meshtastic nie pokazuje ostrzeżeń Holdline.</p>
<ol class="steps">
  <li><h3>Przygotuj komputer</h3><p>Potrzebujesz Linuksa, macOS albo WSL w Windows, a w nim git, Node.js 20 lub nowszy i Python od 3.10 do 3.14. W Ubuntu doinstaluj też pakiet <code>python3-venv</code>.</p></li>
  <li><h3>Wybierz katalog</h3><p>W jego ścieżce nie może być spacji, bo kompilacja skończy się błędem.</p><p>Jeśli chcesz porównać wynik z wydaniem na górze strony, potrzebujesz Linuksa i tych samych katalogów, których używa serwer GitHuba, bo ścieżki wpływają na zawartość pliku. Tak je przygotujesz:</p><pre><code>sudo mkdir -p /home/runner/work/Holdline
sudo chown -R "$USER" /home/runner
cd /home/runner/work/Holdline
export PLATFORMIO_CORE_DIR=/home/runner/.platformio</code></pre></li>
  <li><h3>Sklonuj repozytorium Holdline</h3><p>W <code>version</code> wpisz wersję, którą chcesz skompilować. Znajdziesz ją wyżej, na liście wydań.</p><pre><code>version=0.0.5-dev
git clone https://github.com/MatejPetrik007/Holdline.git
cd Holdline
git checkout "firmware-v$version"</code></pre></li>
  <li><h3>Zainstaluj narzędzia</h3><p>PlatformIO i jego pakiety mają ustalone wersje, żeby wynik zawsze był taki sam.</p><pre><code>python3 -m venv build/venv
source build/venv/bin/activate
PIP_CONSTRAINT=firmware/household/constraints-build.txt pip install -r firmware/household/requirements-build.txt</code></pre></li>
  <li><h3>Skompiluj firmware</h3><p>Dla innej płytki wpisz <code>heltec-vision-master-e213</code>, <code>heltec-vision-master-e290</code> albo <code>diy-s3-eink</code>. Pierwsza kompilacja trwa około 10–20 minut i zajmuje 8 GB na dysku.</p><pre><code>HOLDLINE_VERSION="$version" firmware/household/build.sh heltec-wireless-paper</code></pre></li>
  <li><h3>Porównaj hash</h3><p>Oblicz hash SHA-512 pliku <code>firmware.bin</code>. W katalogach z kroku 2 powinien wyjść taki sam jak przy tym wydaniu na górze strony.</p><pre><code>sha512sum build/out/heltec-wireless-paper/firmware.bin</code></pre></li>
  <li><h3>Wgraj go na płytkę</h3><p>Dla nowej płytki jest w <code>build/out/heltec-wireless-paper/</code> plik <code>firmware.factory.bin</code>. Dalej postępuj jak przy <a href="#/firmware#flash">pierwszym wgraniu kablem</a>.</p></li>
</ol>
<p>Szczegóły i testy bez sprzętu są w pliku <a href="{{REPO}}/blob/main/firmware/README.md" rel="noopener">firmware/README.md</a> w repozytorium Holdline. Holdline opiera się na projekcie <a href="https://github.com/meshtastic/firmware" rel="noopener">Meshtastic</a>.</p>`,

    solar: `
<p class="eyebrow">zasilanie poza siecią</p>
<h1>Zasilanie solarne węzła</h1>
<p class="lede">Węzeł potrzebuje bardzo mało energii. Dzisiejsze panele monokrystaliczne są tanie i wydajne, a użyteczną moc dają nawet pod chmurami. Mały panel i jedno ogniwo Li-ion utrzymają więc węzeł w pracy w dzień i w nocy bez podłączenia do sieci energetycznej.</p>

<div class="grid">
  <div class="card"><div class="feature-icon">⚡</div><h3>Zużycie</h3><p>Węzeł z ESP32-S3 i SX1262 przez większość czasu śpi lub nasłuchuje, a E-Ink pobiera prąd tylko przy zmianie obrazu. Średni pobór to zwykle kilkadziesiąt miliamperów, w trybie oszczędzania często mniej.</p></div>
  <div class="card"><div class="feature-icon">☀</div><h3>Panel</h3><p>Panele monokrystaliczne przetwarzają około 20 % światła słonecznego. Panel 2 W wielkości dłoni wytwarza w przeciętny dzień więcej energii, niż węzeł zużywa.</p></div>
  <div class="card"><div class="feature-icon">🔋</div><h3>Bateria</h3><p>Jedno ogniwo 18650 (≈ 11 Wh) wystarcza na kilka dni bez słońca. Na zimę lub dla routerów dodaj drugie ogniwo równolegle.</p></div>
</div>

<h2>Szacunek według datasheetu</h2>
<div class="math">Średnia węzła: 30 mA × 3,7 V ≈ 0,11 W → ≈ 2,7 Wh na dobę<br>
Bateria: 1 × 18650, 3000 mAh × 3,7 V ≈ 11 Wh → ≈ 4 dni zupełnie bez słońca<br>
Lato, panel 2 W: 2 W × 3 godziny słoneczne × 0,7 straty ≈ 4,2 Wh na dobę ✓<br>
Zima w Europie Środkowej (≈ 1 godzina słoneczna): panel 5–6 W i 2 ogniwa ✓</div>
<div class="callout"><p>Dla własnego zestawu użyj <a href="#/solar#solar-lab">kalkulatora solarnego</a>. Po wpisaniu mocy panelu, pojemności baterii i poboru prądu pokaże czas pracy dla dowolnego miesiąca i symulację dwóch tygodni pogody.</p></div>
<p class="small">Pojemność ogniwa i moc panelu to wartości znamionowe. Średni pobór i godziny słoneczne to szacunek, nie zmierzono ich na konkretnej płytce. Rzeczywisty pobór zależy od roli (klient lub router), odświeżania ekranu, Bluetooth, GPS i mocy nadawania, więc przed doborem zestawu zmierz go miernikiem USB.</p>

<h2 id="power">Łańcuch zasilania</h2>
{{POWER_CHAIN}}
<p>Pełne połączenia z numerami pinów: <a href="#/hardware#pins">Sprzęt → pinout zestawu DIY</a>.</p>

<h2>Wskazówki montażowe</h2>
<ul>
  <li>Skieruj panel na południe i z myślą o zimie pochyl go o około 45–60°. Z bardziej stromego panelu śnieg łatwiej się zsuwa.</li>
  <li><b>Ogniw Li-ion nie wolno ładować poniżej 0 °C.</b> Na mróz użyj ładowarki z odcięciem temperaturowym, która w porę przerwie ładowanie. Ogniwa LiFePO4 nie pomogą. Ich też nie wolno ładować poniżej zera, a firmware nie jest przystosowany do ich napięcia.</li>
  <li>Użyj wodoszczelnej obudowy IP65 z zaworem odpowietrzającym, a zewnętrzną antenę zamontuj jak najwyżej. Wysokość ma większe znaczenie niż moc.</li>
  <li>Trybu oszczędzania energii nie trzeba włączać. Po aktywacji firmware Holdline sam śpi między wiadomościami.</li>
</ul>`,


    access: `
<p class="eyebrow">dostępność</p>
<h1>Wiadomości dla osób głuchych, niewidomych i głuchoniewidomych</h1>
<p class="lede">Proponowany model zakłada, że osoby głuche, niewidome i głuchoniewidome dostaną od państwa węzeł złożony, skonfigurowany i przetestowany, razem z potrzebnymi dodatkami. W konfiguracji pomógłby na życzenie technik. Opaska haptyczna i ekran z językiem migowym to na razie projekt referencyjny.</p>
<div class="toc"><a href="#/access#who">Kto co by dostał</a><a href="#/access#deafblind">Jak to działa dla osób głuchoniewidomych</a><a href="#/access#build">Opaska haptyczna Pro: własna budowa</a><a href="#/access#sign">Wiadomości w języku migowym</a><a href="#/access#compute">Jaki komputer lub GPU</a><a href="#/form#adapted">Rejestracja</a></div>

<h2 id="who">Kto co by dostał</h2>
<div class="grid">
  <div class="card"><div class="feature-icon">⠿</div><h3>Osoby niewidome i słabowidzące</h3>
    <ul><li>Klawiatura brajlowska (6- lub 8-punktowa, akordowa), która pisze prosto do węzła.</li><li>Wiadomości w aplikacji Holdline czyta na głos czytnik ekranu w telefonie.</li><li>Oznaczenia dotykowe na obudowie i przyciskach, skrócona instrukcja w brajlu i jako audio.</li></ul>
    <p class="small">Dostawa kurierem, w razie potrzeby przez technika.</p></div>
  <div class="card"><div class="feature-icon">≋</div><h3>Osoby głuche i słabosłyszące</h3>
    <ul><li>Opaska haptyczna Pro z 8 silniczkami wokół nadgarstka.</li><li>Opaska sama rozpoznaje ważne dźwięki (syrena, czujnik dymu, dzwonek, pukanie, twoje imię) i nadaje każdemu własny wzór wibracji.</li><li>Wiadomości z mesh wibrują i pojawiają się na ekranie E-Ink.</li><li>Opcjonalny hub nasłuchowy pokazuje napisy na żywo z mowy w pomieszczeniu na ekranie E-Ink i w telefonie.</li><li>Do huba można dołączyć ekran z językiem migowym, z wiadomościami i ostrzeżeniami w polskim lub czeskim języku migowym. <a href="#/access#sign">Jak to działa →</a></li></ul>
    <p class="small">Dostawa kurierem, w razie potrzeby przez technika. Instrukcja konfiguracji jako film w polskim języku migowym i jako tekst.</p></div>
  <div class="card"><div class="feature-icon">✋</div><h3>Osoby głuchoniewidome</h3>
    <ul><li>Opaska haptyczna Pro w układzie brajlowskim: 6 silniczków na przedramieniu tworzy jedną komórkę brajla, 2 kolejne sygnalizują spację i alarm. Wiadomości czyta się dotykiem, litera po literze.</li><li>Klawiatura brajlowska do odpowiedzi, każdy klawisz potwierdza wibracja.</li><li>Obsługa nie wymaga wzroku ani słuchu.</li></ul>
    <p class="small">Dostawa kurierem, w razie potrzeby przez technika.</p></div>
</div>
<div class="callout"><p>Komunikacja ze sztabem kryzysowym jest dobrowolna. Węzeł pokaże ostrzeżenia, nawet jeśli nigdy nie napiszesz do sztabu i nie zostawisz danych kontaktowych.</p></div>

<h2 id="deafblind">Jak to działa dla osób głuchoniewidomych</h2>
<div class="two">
  <div>
    <h3>Dostawa i konfiguracja</h3>
    <ul>
      <li>Operator sieci kontaktowałby się z tobą tylko wtedy, gdy tego chcesz, i w wybrany przez ciebie sposób, na przykład przez asystenta, tłumacza-przewodnika lub twoją organizację.</li>
      <li>W razie potrzeby węzeł przywiózłby przeszkolony technik. Komunikowałby się tak, jak ci odpowiada: dotykowym językiem migowym, alfabetem Lorma, pisaniem na dłoni lub brajlem.</li>
      <li>Z pomocą technika można by ustawić siłę wibracji i tempo czytania, przećwiczyć wzory i zamontować węzeł. Obudowa ma oznaczenia dotykowe, a wtyczki solarnej nie da się włożyć odwrotnie.</li>
      <li>Z węzłem można sparować zaufaną osobę, która dostanie twoje SOS. Na życzenie technik przyszedłby ponownie po kilku tygodniach.</li>
    </ul>
  </div>
  <ol class="steps">
    <li><h3>Przychodzi wiadomość</h3><p>Węzeł przekazuje ją opasce. Wszystkie silniczki zwracają uwagę dwoma długimi impulsami.</p></li>
    <li><h3>Zaczynasz czytać</h3><p>Stuknij w opaskę. Litery płyną jako komórki brajla na silniczkach 2 × 3, według ustawień 1–4 na sekundę. Stuknięcie wstrzymuje czytanie, podwójne stuknięcie je powtarza.</p></li>
    <li><h3>Odpowiadasz</h3><p>Pisz na klawiaturze brajlowskiej, każdy znak wraca jako wibracja. Enter wysyła wiadomość do mesh.</p></li>
    <li><h3>Ostrzeżenie się powtarza</h3><p>Ostrzeżenia sztabu kryzysowego mają silny wzór, który powtarza się, dopóki nie potwierdzisz go przytrzymaniem klawisza.</p></li>
    <li><h3>SOS</h3><p>Przytrzymaj dwa klawisze przez 3 sekundy, a SOS trafi do twoich zaufanych osób i sztabu kryzysowego.</p></li>
  </ol>
</div>

<h2 id="build">Opaska haptyczna Pro: własna budowa</h2>
<p>Opaska to open hardware, więc można ją zbudować samodzielnie, choć w proponowanym modelu dostarczałoby ją państwo. Podstawą jest ESP32-S3 z mikrofonem, który przez sterowniki haptyczne steruje 8 liniowymi aktuatorami rezonansowymi (LRA). Działa ze standardowym Meshtastic bez zmian w jego firmwarze: odebrane wiadomości trafiają do opaski przez moduł Serial w trybie <code>TEXTMSG</code>. Prosta opaska z jednym silniczkiem może zamiast tego użyć modułu External Notification ({{UP_DOCS}}).</p>
<div class="two">
  <div><h3>Połączenia</h3><ul>
    <li>XIAO <code>D4/SDA</code>, <code>D5/SCL</code> → multiplekser I²C TCA9548A → 8 × DRV2605L (jeden na kanał) → 8 × LRA.</li>
    <li>XIAO <code>D6/TX</code> → GPIO16 węzła, XIAO <code>D7/RX</code> ← GPIO15 węzła, wspólna GND. Albo bezprzewodowo przez BLE.</li>
    <li>Układ na nadgarstek (osoby głuche): 8 silniczków w pierścieniu, więc opaska pokazuje też kierunek dźwięku. Układ brajlowski (osoby głuchoniewidome): komórka 2 × 3 na przedramieniu + 2 silniczki sterujące.</li>
    <li>1S LiPo 500–1000 mAh na padach baterii XIAO.</li>
  </ul></div>
  <div><h3>Piny węzła dla dodatków</h3>{{PINS_ADDONS}}</div>
</div>
{{BOM_ADDONS}}
<div class="callout warn"><p><b>Status: projekt referencyjny.</b> Firmware opaski i pliki obudowy opublikujemy w repozytorium w <code>hardware/addons/</code>. Silniczki mają skoki prądu, więc zasilaj je z baterii przez sterowniki, nigdy z GPIO. Obudowa ma być zaokrąglona i izolowana, a żadna wibracja nie może trwać bez przerwy dłużej niż kilka sekund.</p></div>

<h2 id="sign">Wiadomości w języku migowym</h2>
<p>Pisany polski czy czeski nie jest dla każdej osoby Głuchej pierwszym językiem. Dlatego hub ma pokazywać wiadomości w języku migowym: polskim (PJM), czeskim (ČZJ) lub w International Sign. Działa całkowicie offline na tym samym NVIDIA Jetson Orin Nano co hub nasłuchowy i wyświetla je na ekranie 10″.</p>
<div class="two">
  <ol class="steps">
    <li><h3>Przychodzi wiadomość</h3><p>Węzeł przekazuje ją opasce. Opaska ją zapisuje i wibruje wzorem dla języka migowego: trzy fale biegną wokół nadgarstka. Tekst pojawia się też na ekranie E-Ink.</p></li>
    <li><h3>Włączasz system</h3><p>Naciśnij duży przycisk na stojaku ekranu. Jetson uruchamia się w około minutę i przez BLE pobiera z opaski wiadomości, które przyszły, gdy był wyłączony.</p></li>
    <li><h3>Wiadomość się odtwarza</h3><p>Ekran pokazuje ją w twoim języku migowym z napisami. Dotknięcie odtwarza ją ponownie, przytrzymanie spowalnia.</p></li>
    <li><h3>System sam się wyłącza</h3><p>Po 10 minutach bez dotyku hub się wyłącza i oszczędza akumulator. Opaska dalej odbiera wiadomości z mesh i nasłuchuje dźwięków w pomieszczeniu.</p></li>
  </ol>
  <div>
    <h3>Co zobaczysz w języku migowym</h3>
    <ul>
      <li>Ostrzeżenia sztabu kryzysowego (powódź, ewakuacja, schronienie, woda pitna, brak prądu, koniec zagrożenia…) mają być nagranymi wcześniej filmami, które stworzą Głusi rodzimi użytkownicy języka migowego razem z organizacjami Głuchych. Ostrzeżenie niesie kod szablonu. Miejsce i czas są dodawane tekstem i alfabetem palcowym.</li>
      <li>Pozostałe wiadomości zobaczysz jako duży, czytelny tekst. Maszynowe tłumaczenie dowolnego tekstu na język migowy nie jest jeszcze na tyle niezawodne, żeby używać go do ostrzeżeń.</li>
      <li>Bibliotekę filmów sztab kryzysowy aktualizowałby <a href="#/firmware#verify">podpisanym wydaniem</a>, tak jak firmware.</li>
      <li>Język można by wybrać przy rejestracji.</li>
    </ul>
  </div>
</div>
<div class="callout warn"><p><b>Status: projekt referencyjny.</b> Filmy muszą nagrać Głusi rodzimi użytkownicy języka migowego, awatar ich nie zastąpi. Ostrzeżenia na opasce i na ekranie E-Ink nie zależą od tego, czy włączysz system. Części i gdzie kupić: <a href="#/hardware#sign">Sprzęt → język migowy</a>.</p></div>

<h2 id="compute">Jaki komputer lub GPU wystarczy</h2>
<p>Dźwięki rozpoznaje sama opaska. Nie potrzebuje do tego GPU, więc działa to także podczas blackoutu. Zamiana mowy na tekst wymaga więcej mocy i zajmuje się nią opcjonalny hub nasłuchowy. Do dostarczania przez państwo proponowany jest Jetson Orin Nano. Tabela pokazuje, co jeszcze wystarczy do własnej budowy.</p>
{{COMPUTE}}
<p class="small">Wartości są orientacyjne. Mowę na tekst zamienia <a href="https://github.com/ggml-org/whisper.cpp" rel="noopener">whisper.cpp</a> lub <a href="https://github.com/SYSTRAN/faster-whisper" rel="noopener">faster-whisper</a>, oba są open source i działają całkowicie offline. Hub potrzebuje zasilania z sieci lub dużej baterii. Podczas blackoutu wiadomości z mesh i alerty dźwiękowe nadal dostarcza sama opaska.</p>

<div class="callout"><p>Schematy i części do własnej budowy są na stronie <a href="#/hardware">Sprzęt</a>.</p></div>

<h2 id="register">Rejestracja</h2>
<p>Nikt jeszcze nie zbiera rejestracji. <a href="#/form#adapted">O co pytałby operator sieci</a></p>`,

    form: `
<p class="eyebrow">rejestracja</p>
<h1>Rejestracja</h1>
<p class="lede">Formularz rejestracyjny miałby tu ten, kto prowadzi sieć, na przykład gmina, województwo lub sztab kryzysowy. Holdline to prototyp, więc nikt nie zbiera rejestracji i żadne węzły nie są dostarczane.</p>
<div class="placeholder">
<h2 id="operator">Miejsce na formularz operatora</h2>
<p>Każdy operator ma własny hosting, bazę danych i zasady, dlatego nie ma tu gotowego formularza. W proponowanym modelu pytałby o:</p>
<ul>
<li id="adapted"><b>Wersję dostosowaną:</b> jakich dodatków potrzebuje osoba z niepełnosprawnością oraz jakiego języka migowego lub układu brajla używa.</li>
<li id="technician"><b>Dostawę:</b> adres, kuriera lub technika i sposób kontaktu z domownikami.</li>
<li id="build"><b>Własną budowę:</b> kto zbuduje węzeł sam i nie potrzebuje dostawy.</li>
</ul>
<p class="small"><b>Dla operatora:</b> pytania o niepełnosprawność oznaczają zbieranie danych o zdrowiu (RODO, artykuł 9). Zanim uruchomisz formularz, ustal podstawę prawną, kto może czytać dane i jak są chronione.</p>
</div>
<p>Już teraz możesz przeczytać o <a href="#/access">dodatkach dostępności</a> oraz o <a href="#/hardware#pins">połączeniach i częściach do własnej budowy</a>.</p>`,

    faq: `
<p class="eyebrow">pytania i odpowiedzi</p>
<h1>Pytania i odpowiedzi techniczne</h1>
<p class="lede">Jak złożyć węzeł, podłączyć go i dołączyć do sieci. Jeśli nie ma tu odpowiedzi, <a href="#/faq#ask">zadaj pytanie</a>. Odpowiedź zostanie opublikowana we wszystkich trzech językach w kanale tylko do odczytu.</p>
<div class="toc"><a href="#/faq#assembly">Częste pytania</a><a href="#/faq#ask">Zadaj pytanie</a><a href="#/faq#channel">Kanał tylko do odczytu</a></div>

<h2 id="assembly">Częste pytania</h2>
<details class="qa" open><summary>Co muszę zrobić, gdy węzeł dotrze?</summary><div>
<p>W proponowanym modelu węzeł przychodzi złożony, zlutowany, wgrany i skonfigurowany. Zostaje:</p>
<ol>
  <li>Przykręć antenę, zawsze zanim węzeł dostanie zasilanie.</li>
  <li>Podłącz panel słoneczny. Wtyczki nie da się włożyć odwrotnie.</li>
  <li>Zamontuj węzeł jak najwyżej, panelem na południe.</li>
  <li>Spójrz na ekran. Pokaże „Brak aktualnych wiadomości.” albo ostatnie ostrzeżenie.</li>
</ol></div></details>
<details class="qa"><summary>Czy muszę lutować?</summary><div><p>Nie. Dostarczane węzły byłyby całkowicie złożone. Lutują tylko osoby, które budują własny węzeł, i dla nich schematy oraz pinout są publiczne.</p></div></details>
<details class="qa"><summary>Chcę zbudować własny węzeł. Jak to zrobić krok po kroku?</summary><div>
<ol>
  <li><b>Najpierw test na biurku.</b> Podłącz DevKitC przez USB i wgraj obraz <code>diy-s3-eink</code> (zob. <a href="#/firmware#flash">pierwsze wgranie kablem</a>). Na czas tej próby połącz GPIO1 i GPIO7 z GND, bo inaczej firmware może zmierzyć rozładowaną baterię albo czekać na wyświetlacz. W logu szeregowym (115200 baud) pojawi się <code>Holdline … on diy-s3-eink</code>, a potem błąd, bo brakuje radia. Następnie usuń obie zworki.</li>
  <li><b>Antena na moduł radiowy.</b> Zawsze podłącz antenę, zanim radio dostanie zasilanie. Nadawanie bez niej może zniszczyć SX1262.</li>
  <li><b>Podłącz radio</b> (SPI + BUSY, DIO1, RESET) według <a href="#/hardware#pins">pinoutu zestawu DIY</a>. Przewody powinny być krótkie, poniżej 10 cm.</li>
  <li><b>Podłącz moduł e-paper</b> (SPI + DC, RST, BUSY). Dzieli 3V3 i GND.</li>
  <li><b>Włącz węzeł ponownie</b> i sprawdź, czy ekran rysuje, a log nie zgłasza już braku radia.</li>
  <li><b>Dodaj zasilanie:</b> panel → ładowarka → bateria → regulator 3,3 V → pin 3V3. Do GPIO1 podłącz dzielnik baterii 100k/100k.</li>
  <li><b>Włóż wszystko do obudowy</b> IP65 z dławikiem kablowym na przewód panelu. Antena powinna być na zewnątrz i jak najwyżej.</li>
</ol>
<p>Części i gdzie je kupić: <a href="#/hardware#bom">Sprzęt → części</a>.</p></div></details>
<details class="qa"><summary>Czy mogę użyć SX1276 / RFM95 zamiast SX1262?</summary><div><p>Bez zmian nie. Firmware Holdline zakłada radio SX1262. SX1276 ma inne piny (DIO0 zamiast BUSY i DIO1), więc trzeba by zmienić definicję płytki i samodzielnie skompilować firmware. SX1262 pobiera też mniej prądu i ma lepszą czułość.</p></div></details>
<details class="qa"><summary>Jakiej częstotliwości używać w Polsce i Czechach?</summary><div><p>Pasmo EU 868 MHz. Firmware Holdline ma je ustawione na stałe i innego nie obsługuje. Do własnej budowy kup radio i antenę w wersji 868 MHz.</p></div></details>
<details class="qa"><summary>Ekran pozostaje pusty. Co teraz?</summary><div><p>W gotowym węźle sprawdź wtyczkę panelu i pozwól baterii ładować się kilka godzin w świetle dziennym. Jeśli to nie pomoże, <a href="#/faq#ask">zadaj pytanie</a>. We własnym węźle sprawdź połączenia BUSY i RST, upewnij się, że model wyświetlacza w wariancie pasuje do twojego panelu (2,13″ i 2,9″ mają inne sterowniki), i zmierz 3,3 V na module. Na płytkach Heltec wyświetlacz jest zasilany przez Vext (GPIO45, LOW = włączone).</p></div></details>
<details class="qa"><summary>Jak podłączyć węzeł do sieci?</summary><div><p>Dostarczane węzły byłyby już podłączone. Na własny węzeł najpierw wgraj firmware Holdline. Kanał i klucze sieci wgra do niego potem kablem centrum kryzysowe. Instrukcja: <a href="#/hardware#connect">Sprzęt → podłączenie własnego węzła</a>.</p></div></details>
<details class="qa"><summary>Skąd mam wiedzieć, że firmware jest autentyczny?</summary><div><p>Strona <a href="#/firmware#verify">Firmware</a> sprawdza w przeglądarce hash SHA-512 oraz podpisy ML-DSA-65 i Ed25519. Potem porównaj odcisk klucza z tym, który jest w README na GitHubie.</p></div></details>
<details class="qa"><summary>Czy klawiaturę brajlowską lub opaskę haptyczną można podłączyć samodzielnie?</summary><div><p>Tak. Oba dodatki to open hardware. Klawiatura używa I²C na GPIO17/18, a opaska haptyczna Pro modułu szeregowego na GPIO15/16. Instrukcja: <a href="#/access#build">Dostępność → własna budowa</a>.</p></div></details>
<details class="qa"><summary>Co robi mesh podczas blackoutu?</summary><div><p>Dalej dostarcza wiadomości, gdy stacje komórkowe milkną. Jak to wygląda, pokazuje <a href="#/demo">symulacja blackoutu</a>.</p></div></details>
<details class="qa"><summary>Czy mogę tu pisać z innymi użytkownikami?</summary><div><p>Nie. Na tej stronie można tylko zadać pytanie. Pytania i odpowiedzi pojawiają się w kanale tylko do odczytu, a użytkownicy nie mogą ich komentować.</p></div></details>

<h2 id="ask">Zadaj pytanie</h2>
<div class="two">
  <div>
    <p>Napisz pytanie po polsku, czesku lub angielsku. Po wysłaniu otworzy się wstępnie wypełniony formularz na GitHubie i tam go wyślij. Potrzebne jest darmowe konto GitHub.</p>
    <ul>
      <li>Każde pytanie najpierw sprawdza opiekun projektu. Dopiero potem trafia do kanału tylko do odczytu poniżej, a odpowiedź pojawi się, gdy będzie gotowa.</li>
      <li>Zatwierdzone pytania są automatycznie tłumaczone na angielski, czeski i polski.</li>
      <li>Docelowo ma odpowiadać tylko sztab kryzysowy gminy. Na razie żadna gmina nie dołączyła, więc odpowiada opiekun projektu. Wątek jest zablokowany i użytkownicy nie mogą w nim odpowiadać.</li>
      <li>Pytanie jest publiczne na GitHubie od razu po wysłaniu, więc <b>nie podawaj danych osobowych</b>. Będzie przy nim widoczna także wybrana gmina.</li>
    </ul>
  </div>
  <div class="card">
    <form class="f" id="ask-form">
      <label><span class="lbl">Kraj</span><select name="country" required><option value="cz">Czechy</option><option value="pl" selected>Polska</option><option value="none">Pytanie ogólne, bez gminy</option></select></label>
      <div class="place" id="ask-place" hidden>
        <label><span class="lbl"></span><select name="region"></select></label>
        <label><span class="lbl"></span><select name="district"></select></label>
        <label><span class="lbl"></span><select name="municipality"></select></label>
      </div>
      <label><span class="lbl">Krótki tytuł</span><input type="text" name="title" maxlength="80" placeholder="np. Ekran pusty po wgraniu"></label>
      <label><span class="lbl">Temat</span><select name="topic"><option>Montaż / połączenia</option><option>Firmware / wgrywanie</option><option>Solar / zasilanie</option><option>Sieć / podłączenie</option><option>Dodatki dostępności</option><option>Inne</option></select></label>
      <label><span class="lbl">Twoje pytanie</span><textarea name="question" required></textarea></label>
      <button class="btn primary" type="submit">Wyślij pytanie →</button>
      <div class="form-msg" id="ask-msg" aria-live="polite"></div>
    </form>
  </div>
</div>

<h2 id="channel" class="channel-head">Kanał tylko do odczytu</h2>
<p class="small">Zatwierdzone pytania i odpowiedzi, automatycznie tłumaczone na wszystkie trzy języki.</p>
<div class="channel" id="channel"><p class="empty">…</p></div>`,

    security: `
<p class="eyebrow">model bezpieczeństwa</p>
<h1>Co chronią hash i podpisy firmware'u</h1>
<h2>Różnica między hashem a podpisem</h2>
<p><b>Hash SHA-512</b> to odcisk pliku. Jeśli w firmwarze zmieni się jeden bit, hash wyjdzie zupełnie inny. Manifest zawiera oczekiwany hash, więc strona <a href="#/firmware#verify">Firmware</a> rozpozna, czy twój <code>.bin</code> zgadza się bit w bit z plikiem zbudowanym przez wydawcę. Kto go zbudował, tego z samego hasha się nie dowiesz.</p>
<p><b>Podpis</b> to kryptograficzna pieczęć wydawcy na manifeście. Jeśli ktoś zmieni manifest lub podmieni firmware, podpis przestanie się zgadzać. Strona Firmware sprawdza go kluczem wydawcy, który jest częścią strony jako <code>pubkey.json</code>.</p>
<h2>Dlaczego kryptografia postkwantowa</h2>
<p>Dzisiejsze podpisy, na przykład Ed25519, opierają się na matematyce, którą przyszłe duże komputery kwantowe mogłyby złamać. ML-DSA (FIPS 204) to standard NIST zaprojektowany tak, by się im oprzeć. Ed25519 pozostaje obok jako hybrydowe zabezpieczenie.</p>
<div class="callout"><p>Ważny podpis dowodzi, że wydanie opublikował posiadacz klucza prywatnego tej strony. <b>Nie</b> jest to zatwierdzenie przez rząd, regulatora ani inny organ. Nie poświadcza też, że firmware jest bezpieczny, wolny od błędów lub legalny w twoim kraju.</p></div>
<h2>Jak sprawdzić klucz publiczny</h2>
<p>Podpis jest tyle wart, co klucz, którym go sprawdzasz. Strona Firmware pokazuje odcisk SHA-512 każdego klucza wydawcy. Porównaj go z odciskiem z innego źródła, np. z README na GitHubie lub z wydrukowanej karty przekazanej osobiście. Jeśli się różnią, nie ufaj żadnemu wynikowi PASS.</p>
<h2>Czego podpisywanie firmware'u nie obejmuje</h2>
<ul>
  <li>Szyfrowania wiadomości. Zapewnia je Meshtastic własnym mechanizmem dla każdego kanału, zob. <a href="https://meshtastic.org/docs/overview/encryption/" rel="noopener">oficjalną dokumentację</a>.</li>
  <li>Legalności nadawania. Za nią odpowiadasz ty. Pasma, moc i zasady cyklu pracy różnią się w zależności od kraju.</li>
  <li>Poprawności informacji o Meshtastic. Ta strona jest nieoficjalna, rozstrzygające jest <a href="https://github.com/meshtastic/firmware" rel="noopener">repozytorium firmware'u Meshtastic</a>.</li>
</ul>
<h2>Weryfikacja krok po kroku</h2>
<ol>
  <li>WebCrypto oblicza SHA-512 obrazu firmware'u, a wynik jest porównywany z hashami w <code>manifest.json</code>.</li>
  <li>Dokładne bajty <code>manifest.json</code> są sprawdzane względem <code>manifest.sig</code> algorytmami ML-DSA-65 i Ed25519 z dołączonej biblioteki noble. Wynik PASS wymaga zgodnego hasha i ważnych podpisów wszystkich algorytmów z <code>signature_algs</code>.</li>
  <li>Wyświetlane są odciski kluczy (SHA-512 każdego klucza publicznego), żeby można je było porównać z innym źródłem.</li>
  <li>Nic nie jest przy tym nigdzie wysyłane.</li>
</ol>
<p>Wydawcy podpisują wydania poleceniem <code>node tools/sign.mjs</code>, zob. README.</p>`,

  },
};
