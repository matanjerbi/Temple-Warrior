# Temple Warrior | חסר השם

משחק פעולה בגוף שלישי על אי מיתולוגי חרב. לוחם בגלימה מתעורר בלי שם, והמתים זוכרים אותו.

**התקנה באנדרואיד:** [הורדת ה־APK האחרון](https://github.com/matanjerbi/Temple-Warrior/releases/latest/download/TempleWarrior.apk)

## מה יש כאן
- `www/` המשחק עצמו (three.js, בלי שלב בנייה). להרצה מקומית: `python3 -m http.server -d www`
- `app/` מעטפת אנדרואיד שמריצה את `www/` בלי אינטרנט
- כל דחיפה ל־`main` בונה APK ומפרסמת אותו כ־Release

| קובץ | תפקיד |
|---|---|
| `js/world.js` | האי: שמיים, ים, קרקע, עשב, מקדש, כפר |
| `js/chars.js` | דמויות, סימולציית בד לגלימה, נשק, אנימציה |
| `js/main.js` | קרב, אויבים, מצלמה, עלילה |
| `js/post.js` | HDR, זוהר, קרני שמש, צבע |

## קרדיטים
- תנועות, גוף הדמויות והצללים: [Mesh2Motion](https://github.com/scottpetrovic/mesh2motion-app), CC0
- טקסטורות סלע, עשב ואדמה: מתוך דוגמאות [PlayCanvas Engine](https://github.com/playcanvas/engine), MIT
- טקסטורת חול: מתוך [Filament](https://github.com/google/filament)
- מפת גלי המים ו־three.js: [three.js](https://github.com/mrdoob/three.js), MIT
- גופנים: Frank Ruhl Libre ו־Heebo, SIL OFL
