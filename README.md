# Hangoló

[Hangtorzító megnyitása](https://kratam.github.io/hangolo/)

Magyar nyelvű, böngészőben működő hangtorzító. A felvétel, az effektek és a WAV-mentés helyben működnek. Egy felvétel vagy importált fájl legfeljebb egyperces lehet. Az elkészült keverés hosszabb is lehet.

Az Egyszerű nézetben a hangokat ikonok jelzik. A Hangsávok nézetben a mikrofonfelvételek, az importált fájlok és a hangtári minták külön mozgathatók, vághatók és effektezhetők. A vágás az eredeti hangban mért kezdő- és végpontot módosítja, a sebesség az így kiválasztott részre vonatkozik. A WAV-mentés a teljes keverést tartalmazza. A szerkesztés folytatásához az oldal bezárása előtt mentsd el a projektet.

Helyi indítás a repó könyvtárából a `python3 -m http.server 8000` paranccsal. Nyisd meg a http://localhost:8000 címet. A mikrofonhoz localhost vagy HTTPS kell.

## Projektmentés

A **Projekt → Projekt mentése** gomb névvel ellátott `.hangolo` fájlt tölt le. A **Projekt → Projekt megnyitása** gombbal másik eszközön is folytathatod a szerkesztést. A mentés kézi, minden letöltés önálló példány.

A fájl a teljes eredeti hangokat is tartalmazza, beleértve a levágott részeket és a némított sávokat. Ha csak a kész hangot szeretnéd megosztani, használd a WAV-letöltést.

## Felhasznált csomagok

- [SoundTouchJS](https://github.com/cutterbl/SoundTouchJS) 0.3.0 – [LGPL](assets/soundtouch.txt), változtatás nélkül, külön modulként
- Microsoft Fluent Emoji 3D (@lobehub/fluent-emoji-3d) – [MIT](assets/emoji.txt)
- Lucide – [ISC](assets/lucide.txt)
- Manrope – [OFL](assets/manrope.txt)

## Hangminták

A [hangtár](credits.html) 52 kategóriában 231 rövid mintát tartalmaz. A [katalógus](sounds/index.json) minden hanghoz megadja az eredeti címet, a szerzőt, a SoundBible- vagy Freesound-oldalt és a licencet. A közkincs és a CC0 mellett [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) és [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) hangokat használ. A mintákat rövidítettük, monóra alakítottuk, normalizáltuk és MP3-ba tömörítettük. A WAV export a felhasznált minták adatait a LIST/INFO megjegyzésbe is elmenti.
