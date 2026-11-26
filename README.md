# Seegang

Ein Roguelite auf einem Radarschirm. Du bist ein Signal auf dem Schirm der
Hafenwache, fremde Kontakte laufen auf, und die Bordsysteme feuern selbsttätig
auf das nächste Ziel. Deine Aufgabe ist die Fahrt: ausweichen, positionieren,
und bei jeder Stufe entscheiden, womit du weitermachst.

Mobile first — die Steuerung ist für einen Daumen links und einen rechts
gebaut, Tastatur ist der Zweitweg.

## Spielen

```bash
npm install
npm run dev      # Entwicklungsserver (für WLAN-Test: npx vite --host)
npm run test     # Kern- und Mechaniktests (node:test)
npm run build    # Produktionsbündel nach dist/
npm run preview  # gebautes Bündel lokal prüfen
```

Der Dev-Server bindet standardmäßig auf `localhost` (Port 5173); zum Testen auf
dem Telefon im selben WLAN lässt er sich gezielt mit `npx vite --host` starten.

## Steuerung

| | Touch | Tastatur |
|---|---|---|
| Fahrt | Floating Joystick frei auf dem Schirm | `WASD` / Pfeiltasten |
| Notmanöver | Taste unten rechts (Linkshänder-Modus: links) | `Leertaste` |
| Karten / Wagnis | Antippen | `1` / `2` / `3`, `R` Auswurf, `B` Streichen |
| Pause | Taste oben Mitte | `Esc` oder `P` |

## Kernmechaniken

**Fahrzeuge der Hafenwache.** Fünf wählbare Schiffe auf dem Startbildschirm —
*Wachboot* (Allrounder), *Brandungskutter* (Nahkampf), *Peilboot* (Präzision),
*Minensucher* (Revierkontrolle) und *Bergungsschlepper* (Ausdauer). Jedes
startet mit eigenem Signalgeber, System und Rumpfprofil.

**Signalgeber.** Bis zu drei Waffen gleichzeitig, jede mit eigener Feuerpause.
Jede hat genau eine exklusive Mechanik, die keine andere über Feuerrate
erreichen kann:

| Signalgeber | Eigenart |
|---|---|
| Taktgeber | jeder 5. Impuls durchschlägt und trifft dreifach |
| Brandungsfächer | dreifacher Schaden unter 150 px, dafür Rückstoß |
| Peilstrahl | lädt auf, solange du **stillstehst** — bis vierfacher Schaden |
| Störsender | hohe, gleichmäßige Schlagzahl ohne Sonderregel |
| Echolot | Projektile kehren um und treffen auf dem Rückweg erneut |

**Marken und Verstärker.** Jedes Wirkereignis trägt Marken (`impuls`,
`druckwelle`, `kälte`, `zersetzung`, `manöver`, `geleit`, `zone`, `signal`,
`nahbereich`, `fernbereich`, `bergung`). Verstärker heben **Marken statt
einzelner Waffen** — ein „+Druckwelle" hebt Grundmine, Wasserbombe, Seemine und
Schleppnetz-Nova gleichzeitig, auch die, die du erst später erwirbst.

**Systeme.** Vier Plätze, je bis zu fünf Ausbaustufen. Zum Überleben:
Lenzpumpe (Regeneration), Wellenbrecher (schluckt einen Treffer), Schotten
dicht, Nebelwand, Rettungsinsel (einmalig, selten). Zum Angriff: Geleitboot,
Wasserbombe, Sturmflut, Grundschleppnetz, Minenleger, Ölspur, Schleppanker,
Suchscheinwerfer, Bordflieger, Funkfeuer, Prallblech.

**Kopplungen.** Zwölf seltene Karten, die eine Marke in eine andere umleiten —
etwa *Kielwasserdruck* (jede Durchfahrt löst eine Druckwelle aus) oder
*Kettenschlag* (große Druckwellen lösen eine zweite aus). Sie sind der Grund,
warum zwei Fahrten mit denselben Karten unterschiedlich spielen.

**Bordbuch.** Zugeklappte Übersicht auf jedem Auswahl- und Pausenbildschirm:
Signalgeber, Systeme mit Stufen, Markenbalken, Kopplungen, Wagnisse — am Ende
der Fahrt zusätzlich mit vollständigem Schadensbuch. Jede Verstärkerkarte sagt
zusätzlich, auf wie viele deiner Quellen sie wirkt.

**Sturmjäger.** Eine Karte, die die Seltenheitsziehung anhebt — passend zur
Beaufort-Leiter, auf der höhere Stufen buchstäblich stärkere Winde sind.

**Drei Plätze mit Rollen.** Das Angebot zieht Platz 1 aus dem, was du schon
hast (Vertiefung), Platz 2 aus dem Rest (Breite), Platz 3 frei. Ohne das wäre
ein Build bei über vierzig Kartentypen nicht mehr entwickelbar.

**Großkampfschiffe & Radar-Ereignisse.** Alle drei Minuten läuft ein
Großkampfschiff auf (*Zerstörer „Nordsee“*, *Schlachtkreuzer „Skagerrak“*,
*Flaggschiff „Mahlstrom“*) mit eigenem Angriffsmuster, Boss-Leiste und
garantiertem Beutegut. Dazwischen unterbrechen optionale Radar-Ereignisse
(*Seenotboje*, *Schmuggler-Konvoi*, *Sturmböe*) die Fahrt mit taktischen
Zusatzzielen.

**Gefechtserfahrung.** Kontakte, die lange auf dem Schirm bleiben, steigen alle
22 s eine Stufe auf (bis vier): schneller, härter, gepanzerter — sichtbar an
**Wimpeln**. Sie geben dafür mehr Signalwert. Liegenlassen wird bestraft, aber
es bleibt eine Versuchung.

**Merkmale.** Kontakte tragen 0–2 Eigenschaften, die gleichzeitig Mechanik und
Aussehen sind: *Gepanzert* (eckige Klammer, blockt Impuls, nicht Druckwelle),
*Getaucht* (gestrichelt, nur während des Sweeps voll verwundbar), *Magnetisch*,
*Verstrahlt*, *Schwer*, *Flink*, *Vereist*, *Gekoppelt* (sichtbare Trosse zum
Partner). 13 Rümpfe × 8 Merkmale — die Vielfalt entsteht aus der Mechanik,
nicht aus gezeichneten Vorlagen.

**Statuseffekte und Synergien.** Vereisung, Korrosion, Grundmine und Bergung
wirken über den Zustand des Ziels, nicht über die Waffe — deshalb lohnt es
sich, zwei Signalgeber zu kombinieren:

- Vereisung + Grundmine → gefrorene Kontakte zersplittern (doppelter Flächenschaden)
- Korrosion + Grundmine → die Detonation reißt eine Korrosionswolke auf
- Bergung + Vereisung → dreifache Chance auf Rumpfreparatur

**Wagnisse.** Wird es zu ruhig, bietet das Spiel einen Handel an: mehr Gefahr
gegen mehr Ertrag, gültig für den Rest der Fahrt. Phasen der Übermacht bleiben
möglich — aber wer zu stark geworden ist, bekommt einen Grund, sich freiwillig
wieder in Gefahr zu bringen, und die Bestenliste belohnt es.

**Neuauswurf und Streichung.** Drei Neuauswürfe und zwei Streichungen pro Fahrt.
Eine Streichung nimmt den Kartentyp dauerhaft aus dem Pool und ersetzt gezielt
nur diesen einen Platz.

**Abschussfolge.** Der Punktefaktor wächst mit der Abschussrate und bricht bei
jedem Rumpftreffer auf 1 ein. Jede volle Stufe wird quittiert — mit Ring, Text
und einem Ton, der mit der Stufe steigt. Der Bestenlisteneintrag sagt damit
etwas über die Spielweise aus, nicht nur über Sitzfleisch.

## Rückmeldung und Ton

Das Spiel gibt sich Mühe, jeden Treffer als Ereignis lesbar zu machen:

- **Trefferstopp** — ein paar Bilder Stillstand bei schweren Einschlägen. Das mit
  Abstand wirksamste Mittel für Wucht.
- **Zeitlupe vor der Auswahl** — die Welt rollt über eine halbe Sekunde aus,
  statt hart anzuhalten.
- **Schockwellen, Kameraruckeln, Bildblitze**, gestaffelt nach Bedeutung: Ein
  gewöhnlicher Kontakt gibt einen Ring, ein Leitschiff hält kurz die Zeit an.
- **Signale auf gekrümmter Bahn** — aufgefasste Signale schwingen mit Schweif
  heran, und ein Funke trägt sie auf einem Bogen zur Erfahrungsleiste, die
  beim Ankommen aufblitzt.
- **Kartenwahl** — die gewählte Karte ploppt auf, die übrigen treten zurück.

**Der Ton ist vollständig generativ.** Keine Audiodateien, kein zusätzlicher
Abruf, keine Fremdquelle in der Content-Security-Policy: 21 Klänge aus
Oszillatoren, gefiltertem Rauschen und einer sparsamen Rückkopplungsverzögerung
als Raum ([`src/audio/`](src/audio/)). Der Radar-Sweep gibt mit einem Ping pro
Umlauf den Grundpuls, Signalaufnahmen steigen eine pentatonische Leiter hinauf,
und jeder Signalgeber hat seinen eigenen Anschlag.

Die Tonerzeugung startet erst bei der ersten Nutzergeste — an Zeigegerät,
Tastatur und Startknopf aufgehängt, damit auch reine Tastaturbedienung Ton bekommt.

## Einstellungen

Erreichbar auf dem Startbildschirm **und** in der Pause — also bevor der erste
Blitz ausgelöst hat. Einzeln abschaltbar und dauerhaft gespeichert:

| Schalter | Betrifft |
|---|---|
| Ton & Lautstärke | alle Klänge, 3 Lautstärkestufen |
| Sonar-Ping | wiederkehrender Takt-Ping je Radar-Umlauf |
| Bildruckeln | Kamerazittern bei Einschlägen |
| Blitze | bildschirmfüllende Aufheller |
| Trefferstopp | kurzes Anhalten der Zeit |
| Zeitlupe | Ausrollen vor Auswahlbildschirmen |
| Vibration | Haptik auf Geräten, die sie können |
| Schadenszahlen | aufsummierte Trefferwerte über Kontakten |
| Linkshänder | spiegelt Manöver-Taste nach links |
| Farbkontrast | Palette für Rot-Grün-Sehschwäche |

Meldet das System `prefers-reduced-motion`, sind Ruckeln, Blitze und
Trefferstopp von vornherein aus. Bewegungsempfindlichkeit und Photosensibilität
sind echte Anforderungen, keine Kür.

## Technik

Kein Framework, keine Laufzeit-Abhängigkeiten im Browser. Das gebaute Bündel
liegt bei rund **95 kB JavaScript und 13 kB CSS** (32 kB / 4 kB gzip). Es wird
**nichts von fremden Servern nachgeladen** — keine Schriftarten, kein CDN.

- **Vite** als Bündler, mehrseitig (Spiel und Impressum)
- **Canvas 2D**, Leuchten über vorgerenderte Sprites statt `shadowBlur`
- **Web Audio**, vollständig synthetisiert — keine Audiodateien
- **localStorage** für Rufzeichen und die lokale Bestenliste — kein Server, keine Datenbank

### Aufbau

```
src/
  main.js              Spielschleife und Ablaufsteuerung
  styles.css           gesamtes CSS
  config/              Balancing und Art Direction — hier wird geschraubt
    theme.js             Palette, Titel, Radar-Sweep
    rarities.js          Beaufort-Skala und Ziehgewichte
    weapons.js           Signalgeber, Traits, Statuseffekte, Synergien
    enemies.js           Kontakttypen, Verhalten, Skalierung
    upgrades.js          Kartenangebot: Waffen, Werte, Verstärker, Systeme, Kopplungen
    tags.js              Marken und ihre Bedeutung
    systems.js           Systeme und ihre Ausbaustufen
    couplings.js         Kopplungen
    pacts.js             Wagnisse
  core/                world (Leinwand, Listen), state, clock, input, storage, settings
  entities/            player, enemy, bullet, orb, allies, fx
  systems/             damage (zentrale Auflösung), combat, loadout, director, spatial
  audio/               synth (Signalweg), sfx (benannte Klänge)
  render/              renderer (Radarschirm), glow (Sprite-Cache), juice (Wucht)
  ui/                  hud, cards, logbook, screens, settings-panel
```

Wer am Balancing dreht, kommt mit `src/config/` aus. Wer die Optik ändern will,
mit `src/config/theme.js` und `src/render/`.

### Zeitrechnung

Zwei getrennte Uhren:

- `clock.now` (`core/clock.js`) ist die **Spielzeit**. Sie steht bei Pause still
  und wird von der Slow-Motion-Rampe gedehnt. Alles, was Spielverhalten steuert
  — Feuerpausen, Cooldowns, Schutzfenster, Wellensteuerung — liest sie.
- `performance.now()` bleibt der Wanduhr vorbehalten, etwa der Slow-Motion-Rampe
  und der Treffer-Wucht.

Sämtliche Bewegung skaliert mit der tatsächlich verstrichenen Zeit. Das Spiel
läuft auf 30, 60, 120 und 144 Hz gleich schnell — nachgemessen liegt die
Projektilstrecke über 30 bis 240 Hz innerhalb von 0,2 %.

## Deployment

Netlify, konfiguriert in `netlify.toml`:

- Build `npm run build`, Verzeichnis `dist`
- keine Funktionen, keine Umgebungsvariablen — reine statische Seite
- Content-Security-Policy erlaubt ausschließlich eigene Quellen
- gehashte Assets dauerhaft im Cache, HTML nie

### Bestenliste

Die Bestenliste ist **lokal**: Jede beendete Fahrt wird automatisch im
`localStorage` des Browsers eingetragen (Schlüssel `seegang_lokale_bestwerte`,
die besten 50 werden aufbewahrt, die besten zehn angezeigt). Der
Abschlussbildschirm hebt die aktuelle Fahrt hervor und nennt ihren Platz.
Es gibt keine globale Bestenliste und nichts wird übertragen.

## Rechtliches

`impressum.html` enthält Impressum und Datenschutzerklärung und beschreibt
genau das, was die Anwendung tatsächlich tut.

## Konzept und Analyse

[`KONZEPT.md`](KONZEPT.md) beschreibt die Ausbaustufe mit Marken, Systemen,
Kopplungen und Gefechtserfahrung — inklusive dessen, was die Messung am Entwurf
geändert hat und was sie *nicht* zeigen konnte.

[`ANALYSE.md`](ANALYSE.md) dokumentiert die Bestandsaufnahme des Prototyps, aus
der dieser Umbau hervorgegangen ist — inklusive der Rechnungen zu Balancing und
Skalierung.

## Lizenz

Apache-Lizenz 2.0, siehe [`LICENSE`](LICENSE).
