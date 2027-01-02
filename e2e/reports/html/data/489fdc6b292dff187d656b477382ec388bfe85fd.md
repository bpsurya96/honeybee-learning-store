# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: database/failure-fallback.spec.ts >> Database Failure & Fallback Behavior >> theme books surfaces DB error instead of silent static fallback on HTTP 500
- Location: e2e/database/failure-fallback.spec.ts:172:5

# Error details

```
Error: FALLBACK FINDING on /theme-books.html: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.

expect(received).toBe(expected) // Object.is equality

Expected: true
Received: false
```

# Page snapshot

```yaml
- generic [active] [ref=e1]:
  - banner [ref=e2]:
    - navigation "Main navigation" [ref=e4]:
      - link "HoneyBee Learning HoneyBee Learning Personalised Kids Books" [ref=e5] [cursor=pointer]:
        - /url: /
        - img "HoneyBee Learning" [ref=e6]
        - generic [ref=e7]:
          - generic [ref=e8]:
            - emphasis [ref=e9]: HoneyBee
            - text: Learning
          - generic [ref=e10]: Personalised Kids Books
      - list [ref=e11]:
        - listitem [ref=e12]:
          - link "Home" [ref=e13] [cursor=pointer]:
            - /url: /
        - listitem [ref=e14]:
          - button "Collections" [ref=e15] [cursor=pointer]
        - listitem [ref=e18]:
          - link "Reviews" [ref=e19] [cursor=pointer]:
            - /url: /reviews.html
        - listitem [ref=e20]:
          - link "Enquiry" [ref=e21] [cursor=pointer]:
            - /url: /enquiry.html
      - generic [ref=e22]:
        - link "Open Cart" [ref=e23] [cursor=pointer]:
          - /url: /cart.html
          - generic [ref=e28]: Cart
          - generic [ref=e29]: "0"
        - link "Sign in with Google" [ref=e30] [cursor=pointer]:
          - /url: /login.html?next=theme-books.html
          - generic [ref=e34]: Sign In
  - main [ref=e35]:
    - generic [ref=e37]:
      - generic [ref=e38]:
        - generic [ref=e39]: 📚 20 Personalised Themes
        - heading "Theme Based Activity Books" [level=1] [ref=e40]
        - paragraph [ref=e41]:
          - text: Kids learn faster when their favourite world is on every page! Pick a theme, choose
          - strong [ref=e42]: Paper or Reusable Wipe & Clean
          - text: ", match their age (2–12), and add their"
          - strong [ref=e43]: name & photo
          - text: .
        - generic [ref=e44]:
          - generic [ref=e45]: 📄 Paper (A4 · 50 Pages)
          - generic [ref=e46]: ♻️ Reusable (100+ Uses)
          - generic [ref=e47]: 🎯 Ages 2–12
          - generic [ref=e48]: ✨ Name + Photo
        - generic [ref=e49]:
          - link "Explore Themes ↓" [ref=e50] [cursor=pointer]:
            - /url: "#tb-catalog"
          - link "Edition Matcher" [ref=e51] [cursor=pointer]:
            - /url: "#tb-matcher"
      - generic "3D featured themes carousel" [ref=e52]:
        - generic [ref=e53]:
          - link [ref=e54] [cursor=pointer]:
            - /url: /products/detail.html?slug=unicorn
            - img "Unicorn Magic" [ref=e55]
          - link [ref=e56] [cursor=pointer]:
            - /url: /products/detail.html?slug=dino
            - img "Dino Theme" [ref=e57]
          - link [ref=e58] [cursor=pointer]:
            - /url: /products/detail.html?slug=thomas
            - img "Thomas & Friends" [ref=e59]
          - link [ref=e60] [cursor=pointer]:
            - /url: /products/detail.html?slug=krishna
            - img "Krishna Theme" [ref=e61]
          - link [ref=e62] [cursor=pointer]:
            - /url: /products/detail.html?slug=space
            - img "Space Theme" [ref=e63]
        - button "Previous theme" [ref=e64] [cursor=pointer]: ‹
        - button "Next theme" [ref=e65] [cursor=pointer]: ›
        - generic [ref=e66]: ✨ Dino Theme · Name + Photo Custom
    - generic [ref=e68]:
      - generic [ref=e69]:
        - generic [ref=e70]: 🎨
        - generic [ref=e71]:
          - strong [ref=e72]: 20+ Loved Themes
          - generic [ref=e73]: Dinosaurs, deities, heroes & more
      - generic [ref=e74]:
        - generic [ref=e75]: ♻️
        - generic [ref=e76]:
          - strong [ref=e77]: Paper or Reusable
          - generic [ref=e78]: 250 GSM or laminated wipe-clean
      - generic [ref=e79]:
        - generic [ref=e80]: 🧠
        - generic [ref=e81]:
          - strong [ref=e82]: 3 Age Levels
          - generic [ref=e83]: 2–5, 5–8 & 8–12 years
      - generic [ref=e84]:
        - generic [ref=e85]: 🎁
        - generic [ref=e86]:
          - strong [ref=e87]: Free Goodies
          - generic [ref=e88]: Stationery & stickers included
    - region "Interactive edition matcher" [ref=e89]:
      - generic [ref=e91]:
        - generic [ref=e92]:
          - generic [ref=e93]: 🧭 Smart Book Finder
          - heading "Match the Right Format & Age" [level=2] [ref=e94]
          - paragraph [ref=e95]: Tap your preferences — we instantly highlight matching themes and pricing below.
          - generic [ref=e96]:
            - generic [ref=e97]: 1. Format
            - group "Select format" [ref=e98]:
              - button "All Formats" [ref=e99] [cursor=pointer]
              - button "📄 Paper" [ref=e100] [cursor=pointer]
              - button "♻️ Reusable" [ref=e101] [cursor=pointer]
          - generic [ref=e102]:
            - generic [ref=e103]: 2. Child's Age
            - group "Select age group" [ref=e104]:
              - button "All Ages" [ref=e105] [cursor=pointer]
              - button "2–5 yrs" [ref=e106] [cursor=pointer]
              - button "5–8 yrs" [ref=e107] [cursor=pointer]
              - button "8–12 yrs" [ref=e108] [cursor=pointer]
          - generic [ref=e109]:
            - generic [ref=e110]: 3. Edition
            - group "Select edition" [ref=e111]:
              - button "Both Editions" [ref=e112] [cursor=pointer]
              - button "Standard" [ref=e113] [cursor=pointer]
              - button "✨ Customized" [ref=e114] [cursor=pointer]
        - generic [ref=e115]:
          - generic [ref=e116]:
            - strong [ref=e117]: 20 matching themes
            - generic [ref=e118]: From ₹299
          - paragraph [ref=e119]: Browse every Paper & Reusable theme across ages 2–12. Pick any card to customise your child's name and cover photo.
          - list [ref=e120]:
            - listitem [ref=e121]: ✔ Age-appropriate tracing, puzzles, matching & colouring
            - listitem [ref=e122]: ✔ Standard & Name/Photo Customized editions available
            - listitem [ref=e123]: ✔ No online payment needed to place an order request
          - link "See Matching Themes ↓" [ref=e124] [cursor=pointer]:
            - /url: "#tb-catalog"
    - generic [ref=e126]:
      - generic [ref=e127]:
        - heading "Choose Your Child's Favourite Theme" [level=2] [ref=e128]
        - paragraph [ref=e129]: Search or pick an interest below — every theme opens a quick 3-tap customiser.
      - generic [ref=e130]:
        - generic [ref=e131]:
          - generic [aria-hidden] [ref=e132]: 🔍
          - textbox "Search themes" [ref=e133]:
            - /placeholder: Search Dino, Krishna, Unicorn, Batman, Cars…
        - button "Reset Filters" [ref=e134] [cursor=pointer]
      - tablist "Filter themes by interest" [ref=e135]:
        - button "All (20)" [ref=e136] [cursor=pointer]
        - button "⭐ Popular" [ref=e137] [cursor=pointer]
        - button "🦸 Superheroes" [ref=e138] [cursor=pointer]
        - button "🪔 Devotional" [ref=e139] [cursor=pointer]
        - button "🦁 Animals & Nature" [ref=e140] [cursor=pointer]
        - button "🚀 Space & Vehicles" [ref=e141] [cursor=pointer]
        - button "🦄 Magic & Tales" [ref=e142] [cursor=pointer]
      - generic [ref=e143]:
        - text: Showing
        - strong [ref=e144]: "20"
        - text: themes
      - generic [ref=e145]:
        - article [ref=e146]:
          - link "Dino Theme Popular 📄 Paper" [ref=e147] [cursor=pointer]:
            - /url: /products/detail.html?slug=dino
            - img "Dino Theme" [ref=e148]
            - generic [ref=e149]: Popular
            - generic [ref=e150]: 📄 Paper
          - generic [ref=e151]:
            - heading "Dino Theme" [level=3] [ref=e152]
            - paragraph [ref=e153]: Name tracing, matching letters & word search in a fun dinosaur adventure.
            - generic [ref=e154]:
              - generic [ref=e155]: 2–5
              - generic [ref=e156]: 5–8
              - generic [ref=e157]: 8–12
            - generic [ref=e158]:
              - strong [ref=e159]: From ₹299
              - link "Customize →" [ref=e160] [cursor=pointer]:
                - /url: /products/detail.html?slug=dino
        - article [ref=e161]:
          - link "Krishna Theme Popular 📄 Paper" [ref=e162] [cursor=pointer]:
            - /url: /products/detail.html?slug=krishna
            - img "Krishna Theme" [ref=e163]
            - generic [ref=e164]: Popular
            - generic [ref=e165]: 📄 Paper
          - generic [ref=e166]:
            - heading "Krishna Theme" [level=3] [ref=e167]
            - paragraph [ref=e168]: Tracing, colouring & early math inspired by Lord Krishna and Vrindavan.
            - generic [ref=e169]:
              - generic [ref=e170]: 2–5
              - generic [ref=e171]: 5–8
              - generic [ref=e172]: 8–12
            - generic [ref=e173]:
              - strong [ref=e174]: From ₹299
              - link "Customize →" [ref=e175] [cursor=pointer]:
                - /url: /products/detail.html?slug=krishna
        - article [ref=e176]:
          - link "Space Theme STEM 📄 Paper" [ref=e177] [cursor=pointer]:
            - /url: /products/detail.html?slug=space
            - img "Space Theme" [ref=e178]
            - generic [ref=e179]: STEM
            - generic [ref=e180]: 📄 Paper
          - generic [ref=e181]:
            - heading "Space Theme" [level=3] [ref=e182]
            - paragraph [ref=e183]: Rockets, planets & stars for curious little astronauts and explorers.
            - generic [ref=e184]:
              - generic [ref=e185]: 2–5
              - generic [ref=e186]: 5–8
              - generic [ref=e187]: 8–12
            - generic [ref=e188]:
              - strong [ref=e189]: From ₹299
              - link "Customize →" [ref=e190] [cursor=pointer]:
                - /url: /products/detail.html?slug=space
        - article [ref=e191]:
          - link "Ocean Theme Learning 📄 Paper" [ref=e192] [cursor=pointer]:
            - /url: /products/detail.html?slug=ocean
            - img "Ocean Theme" [ref=e193]
            - generic [ref=e194]: Learning
            - generic [ref=e195]: 📄 Paper
          - generic [ref=e196]:
            - heading "Ocean Theme" [level=3] [ref=e197]
            - paragraph [ref=e198]: Underwater tracing, colouring & counting with friendly sea creatures.
            - generic [ref=e199]:
              - generic [ref=e200]: 2–5
              - generic [ref=e201]: 5–8
              - generic [ref=e202]: 8–12
            - generic [ref=e203]:
              - strong [ref=e204]: From ₹299
              - link "Customize →" [ref=e205] [cursor=pointer]:
                - /url: /products/detail.html?slug=ocean
        - article [ref=e206]:
          - link "Unicorn Magic Bestseller 📄 Paper" [ref=e207] [cursor=pointer]:
            - /url: /products/detail.html?slug=unicorn
            - img "Unicorn Magic" [ref=e208]
            - generic [ref=e209]: Bestseller
            - generic [ref=e210]: 📄 Paper
          - generic [ref=e211]:
            - heading "Unicorn Magic" [level=3] [ref=e212]
            - paragraph [ref=e213]: Magical rainbows, stars & castles that make early learning sparkle.
            - generic [ref=e214]:
              - generic [ref=e215]: 2–5
              - generic [ref=e216]: 5–8
              - generic [ref=e217]: 8–12
            - generic [ref=e218]:
              - strong [ref=e219]: From ₹299
              - link "Customize →" [ref=e220] [cursor=pointer]:
                - /url: /products/detail.html?slug=unicorn
        - article [ref=e221]:
          - link "Jungle Safari Popular 📄 Paper" [ref=e222] [cursor=pointer]:
            - /url: /products/detail.html?slug=jungle
            - img "Jungle Safari" [ref=e223]
            - generic [ref=e224]: Popular
            - generic [ref=e225]: 📄 Paper
          - generic [ref=e226]:
            - heading "Jungle Safari" [level=3] [ref=e227]
            - paragraph [ref=e228]: Wild learning fun with lion, elephant, monkey & giraffe friends.
            - generic [ref=e229]:
              - generic [ref=e230]: 2–5
              - generic [ref=e231]: 5–8
              - generic [ref=e232]: 8–12
            - generic [ref=e233]:
              - strong [ref=e234]: From ₹299
              - link "Customize →" [ref=e235] [cursor=pointer]:
                - /url: /products/detail.html?slug=jungle
        - article [ref=e236]:
          - link "Barbie Princess Popular 📄 Paper" [ref=e237] [cursor=pointer]:
            - /url: /products/detail.html?slug=princess
            - img "Barbie Princess" [ref=e238]
            - generic [ref=e239]: Popular
            - generic [ref=e240]: 📄 Paper
          - generic [ref=e241]:
            - heading "Barbie Princess" [level=3] [ref=e242]
            - paragraph [ref=e243]: Crowns, castles & creative learning for confident little readers.
            - generic [ref=e244]:
              - generic [ref=e245]: 2–5
              - generic [ref=e246]: 5–8
              - generic [ref=e247]: 8–12
            - generic [ref=e248]:
              - strong [ref=e249]: From ₹299
              - link "Customize →" [ref=e250] [cursor=pointer]:
                - /url: /products/detail.html?slug=princess
        - article [ref=e251]:
          - link "Butterfly Garden Learning 📄 Paper" [ref=e252] [cursor=pointer]:
            - /url: /products/detail.html?slug=butterfly
            - img "Butterfly Garden" [ref=e253]
            - generic [ref=e254]: Learning
            - generic [ref=e255]: 📄 Paper
          - generic [ref=e256]:
            - heading "Butterfly Garden" [level=3] [ref=e257]
            - paragraph [ref=e258]: Colourful nature-inspired tracing, counting & pattern matching.
            - generic [ref=e259]:
              - generic [ref=e260]: 2–5
              - generic [ref=e261]: 5–8
              - generic [ref=e262]: 8–12
            - generic [ref=e263]:
              - strong [ref=e264]: From ₹299
              - link "Customize →" [ref=e265] [cursor=pointer]:
                - /url: /products/detail.html?slug=butterfly
        - article [ref=e266]:
          - link "Murugan Theme Spiritual 📄 Paper" [ref=e267] [cursor=pointer]:
            - /url: /products/detail.html?slug=murugan
            - img "Murugan Theme" [ref=e268]
            - generic [ref=e269]: Spiritual
            - generic [ref=e270]: 📄 Paper
          - generic [ref=e271]:
            - heading "Murugan Theme" [level=3] [ref=e272]
            - paragraph [ref=e273]: Value-based early learning with Vel, peacock & spiritual symbols.
            - generic [ref=e274]:
              - generic [ref=e275]: 2–5
              - generic [ref=e276]: 5–8
              - generic [ref=e277]: 8–12
            - generic [ref=e278]:
              - strong [ref=e279]: From ₹299
              - link "Customize →" [ref=e280] [cursor=pointer]:
                - /url: /products/detail.html?slug=murugan
        - article [ref=e281]:
          - link "Little Radha Krishna Devotional 📄 Paper" [ref=e282] [cursor=pointer]:
            - /url: /products/detail.html?slug=radha-krishna
            - img "Little Radha Krishna" [ref=e283]
            - generic [ref=e284]: Devotional
            - generic [ref=e285]: 📄 Paper
          - generic [ref=e286]:
            - heading "Little Radha Krishna" [level=3] [ref=e287]
            - paragraph [ref=e288]: Devotional tracing, colouring & cultural learning activities.
            - generic [ref=e289]:
              - generic [ref=e290]: 2–5
              - generic [ref=e291]: 5–8
              - generic [ref=e292]: 8–12
            - generic [ref=e293]:
              - strong [ref=e294]: From ₹299
              - link "Customize →" [ref=e295] [cursor=pointer]:
                - /url: /products/detail.html?slug=radha-krishna
        - article [ref=e296]:
          - link "Dora Buji Adventure Learning 📄 Paper" [ref=e297] [cursor=pointer]:
            - /url: /products/detail.html?slug=dora
            - img "Dora Buji Adventure" [ref=e298]
            - generic [ref=e299]: Learning
            - generic [ref=e300]: 📄 Paper
          - generic [ref=e301]:
            - heading "Dora Buji Adventure" [level=3] [ref=e302]
            - paragraph [ref=e303]: Maps, paths, mazes & problem-solving puzzles for explorers.
            - generic [ref=e304]:
              - generic [ref=e305]: 2–5
              - generic [ref=e306]: 5–8
              - generic [ref=e307]: 8–12
            - generic [ref=e308]:
              - strong [ref=e309]: From ₹299
              - link "Customize →" [ref=e310] [cursor=pointer]:
                - /url: /products/detail.html?slug=dora
        - article [ref=e311]:
          - link "Christmas Theme Festive 📄 Paper" [ref=e312] [cursor=pointer]:
            - /url: /products/detail.html?slug=christmas
            - img "Christmas Theme" [ref=e313]
            - generic [ref=e314]: Festive
            - generic [ref=e315]: 📄 Paper
          - generic [ref=e316]:
            - heading "Christmas Theme" [level=3] [ref=e317]
            - paragraph [ref=e318]: Festive Santa, bells & stars tracing, colouring and math book.
            - generic [ref=e319]:
              - generic [ref=e320]: 2–5
              - generic [ref=e321]: 5–8
              - generic [ref=e322]: 8–12
            - generic [ref=e323]:
              - strong [ref=e324]: From ₹299
              - link "Customize →" [ref=e325] [cursor=pointer]:
                - /url: /products/detail.html?slug=christmas
        - article [ref=e326]:
          - link "Little Singham New 📄 Paper" [ref=e327] [cursor=pointer]:
            - /url: /products/detail.html?slug=singham
            - img "Little Singham" [ref=e328]
            - generic [ref=e329]: New
            - generic [ref=e330]: 📄 Paper
          - generic [ref=e331]:
            - heading "Little Singham" [level=3] [ref=e332]
            - paragraph [ref=e333]: Action-packed tracing & colouring book built for pencil control.
            - generic [ref=e334]:
              - generic [ref=e335]: 2–5
              - generic [ref=e336]: 5–8
              - generic [ref=e337]: 8–12
            - generic [ref=e338]:
              - strong [ref=e339]: From ₹299
              - link "Customize →" [ref=e340] [cursor=pointer]:
                - /url: /products/detail.html?slug=singham
        - article [ref=e341]:
          - link "Thomas & Friends Reusable ♻️ Reusable" [ref=e342] [cursor=pointer]:
            - /url: /products/detail.html?slug=thomas
            - img "Thomas & Friends" [ref=e343]
            - generic [ref=e344]: Reusable
            - generic [ref=e345]: ♻️ Reusable
          - generic [ref=e346]:
            - heading "Thomas & Friends" [level=3] [ref=e347]
            - paragraph [ref=e348]: Laminated waterproof wipe-and-learn book for 100+ practice sessions.
            - generic [ref=e349]:
              - generic [ref=e350]: 2–5
              - generic [ref=e351]: 5–8
              - generic [ref=e352]: 8–12
            - generic [ref=e353]:
              - strong [ref=e354]: From ₹349
              - link "Customize →" [ref=e355] [cursor=pointer]:
                - /url: /products/detail.html?slug=thomas
        - article [ref=e356]:
          - link "Batman Reusable ♻️ Reusable" [ref=e357] [cursor=pointer]:
            - /url: /products/detail.html?slug=batman
            - img "Batman" [ref=e358]
            - generic [ref=e359]: Reusable
            - generic [ref=e360]: ♻️ Reusable
          - generic [ref=e361]:
            - heading "Batman" [level=3] [ref=e362]
            - paragraph [ref=e363]: Superhero laminated wipe-and-learn workbook with marker included.
            - generic [ref=e364]:
              - generic [ref=e365]: 2–5
              - generic [ref=e366]: 5–8
              - generic [ref=e367]: 8–12
            - generic [ref=e368]:
              - strong [ref=e369]: From ₹349
              - link "Customize →" [ref=e370] [cursor=pointer]:
                - /url: /products/detail.html?slug=batman
        - article [ref=e371]:
          - link "Roads & Cars Reusable ♻️ Reusable" [ref=e372] [cursor=pointer]:
            - /url: /products/detail.html?slug=cars
            - img "Roads & Cars" [ref=e373]
            - generic [ref=e374]: Reusable
            - generic [ref=e375]: ♻️ Reusable
          - generic [ref=e376]:
            - heading "Roads & Cars" [level=3] [ref=e377]
            - paragraph [ref=e378]: Vehicle-themed waterproof wipe-clean tracing workbook.
            - generic [ref=e379]:
              - generic [ref=e380]: 2–5
              - generic [ref=e381]: 5–8
              - generic [ref=e382]: 8–12
            - generic [ref=e383]:
              - strong [ref=e384]: From ₹349
              - link "Customize →" [ref=e385] [cursor=pointer]:
                - /url: /products/detail.html?slug=cars
        - article [ref=e386]:
          - link "Cocomelon Reusable ♻️ Reusable" [ref=e387] [cursor=pointer]:
            - /url: /products/detail.html?slug=cocomelon
            - img "Cocomelon" [ref=e388]
            - generic [ref=e389]: Reusable
            - generic [ref=e390]: ♻️ Reusable
          - generic [ref=e391]:
            - heading "Cocomelon" [level=3] [ref=e392]
            - paragraph [ref=e393]: Playful laminated wipe-and-learn tracing & numbers workbook.
            - generic [ref=e394]:
              - generic [ref=e395]: 2–5
              - generic [ref=e396]: 5–8
              - generic [ref=e397]: 8–12
            - generic [ref=e398]:
              - strong [ref=e399]: From ₹349
              - link "Customize →" [ref=e400] [cursor=pointer]:
                - /url: /products/detail.html?slug=cocomelon
        - article [ref=e401]:
          - link "Hulk Reusable ♻️ Reusable" [ref=e402] [cursor=pointer]:
            - /url: /products/detail.html?slug=hulk
            - img "Hulk" [ref=e403]
            - generic [ref=e404]: Reusable
            - generic [ref=e405]: ♻️ Reusable
          - generic [ref=e406]:
            - heading "Hulk" [level=3] [ref=e407]
            - paragraph [ref=e408]: Strong superhero laminated wipe-and-learn writing workbook.
            - generic [ref=e409]:
              - generic [ref=e410]: 2–5
              - generic [ref=e411]: 5–8
              - generic [ref=e412]: 8–12
            - generic [ref=e413]:
              - strong [ref=e414]: From ₹349
              - link "Customize →" [ref=e415] [cursor=pointer]:
                - /url: /products/detail.html?slug=hulk
        - article [ref=e416]:
          - link "Spiderman Reusable ♻️ Reusable" [ref=e417] [cursor=pointer]:
            - /url: /products/detail.html?slug=spiderman
            - img "Spiderman" [ref=e418]
            - generic [ref=e419]: Reusable
            - generic [ref=e420]: ♻️ Reusable
          - generic [ref=e421]:
            - heading "Spiderman" [level=3] [ref=e422]
            - paragraph [ref=e423]: Web-slinging laminated wipe-and-learn tracing workbook.
            - generic [ref=e424]:
              - generic [ref=e425]: 2–5
              - generic [ref=e426]: 5–8
              - generic [ref=e427]: 8–12
            - generic [ref=e428]:
              - strong [ref=e429]: From ₹349
              - link "Customize →" [ref=e430] [cursor=pointer]:
                - /url: /products/detail.html?slug=spiderman
        - article [ref=e431]:
          - link "Vir The Robot Boy Reusable ♻️ Reusable" [ref=e432] [cursor=pointer]:
            - /url: /products/detail.html?slug=vir-robot
            - img "Vir The Robot Boy" [ref=e433]
            - generic [ref=e434]: Reusable
            - generic [ref=e435]: ♻️ Reusable
          - generic [ref=e436]:
            - heading "Vir The Robot Boy" [level=3] [ref=e437]
            - paragraph [ref=e438]: 15 laminated reusable pages for repeated marker practice.
            - generic [ref=e439]:
              - generic [ref=e440]: 2–5
              - generic [ref=e441]: 5–8
              - generic [ref=e442]: 8–12
            - generic [ref=e443]:
              - strong [ref=e444]: From ₹449
              - link "Customize →" [ref=e445] [cursor=pointer]:
                - /url: /products/detail.html?slug=vir-robot
    - generic [ref=e447]:
      - generic [ref=e448]:
        - heading "Paper vs Reusable · Quick Guide" [level=2] [ref=e449]
        - paragraph [ref=e450]: Both are available in Standard or Name + Photo Customized editions.
      - generic [ref=e451]:
        - generic [ref=e452]:
          - generic [ref=e453]:
            - generic [ref=e454]: 📄
            - generic [ref=e455]:
              - heading "Paper Activity Book" [level=3] [ref=e456]
              - text: A4 · 50 Thick 250 GSM Pages
          - list [ref=e457]:
            - listitem [ref=e458]: ✔ Write, trace, colour & keep forever as a milestone keepsake
            - listitem [ref=e459]: ✔ Free pencil, eraser & motivational stickers included
            - listitem [ref=e460]: ✔ Great for gifting, travel & daily screen-free habit building
            - listitem [ref=e461]:
              - text: ✔ Starting at
              - strong [ref=e462]: ₹299
        - generic [ref=e463]:
          - generic [ref=e464]:
            - generic [ref=e465]: ♻️
            - generic [ref=e466]:
              - heading "Reusable Wipe & Learn" [level=3] [ref=e467]
              - text: A4 Laminated · 100+ Uses
          - list [ref=e468]:
            - listitem [ref=e469]: ✔ Waterproof laminated pages — write, wipe & repeat daily!
            - listitem [ref=e470]: ✔ Whiteboard marker & motivational stickers included
            - listitem [ref=e471]: ✔ Ideal for toddlers mastering pencil grip, ABCs & numbers
            - listitem [ref=e472]:
              - text: ✔ Starting at
              - strong [ref=e473]: ₹349
    - generic [ref=e475]:
      - heading "Frequently Asked Questions" [level=2] [ref=e477]
      - generic [ref=e478]:
        - group [ref=e479]:
          - generic "What is the difference between Standard and Customized editions? +" [ref=e480] [cursor=pointer]
        - group [ref=e481]:
          - generic "How are the activities adjusted for ages 2–5, 5–8, and 8–12? +" [ref=e482] [cursor=pointer]
        - group [ref=e483]:
          - generic "Can I order a theme not listed here? +" [ref=e484] [cursor=pointer]
  - contentinfo [ref=e485]:
    - generic [ref=e488]:
      - generic [ref=e489]:
        - generic [aria-hidden] [ref=e490]: 🎨
        - generic [ref=e491]:
          - strong [ref=e492]: Handcrafted in Chennai
          - generic [ref=e493]: Made with love & care
      - generic [ref=e494]:
        - generic [aria-hidden] [ref=e495]: 🚚
        - generic [ref=e496]:
          - strong [ref=e497]: Pan-India Delivery
          - generic [ref=e498]: Tracked doorstep shipping
      - generic [ref=e499]:
        - generic [aria-hidden] [ref=e500]: ✨
        - generic [ref=e501]:
          - strong [ref=e502]: Personalised Editions
          - generic [ref=e503]: Name & photo covers
      - generic [ref=e504]:
        - generic [aria-hidden] [ref=e505]: 🐝
        - generic [ref=e506]:
          - strong [ref=e507]: Earn Bee Points
          - generic [ref=e508]: Save on every order
    - generic [ref=e509]:
      - generic [ref=e510]:
        - link "HoneyBee Learning HoneyBee Learning Personalised Kids Books" [ref=e511] [cursor=pointer]:
          - /url: /
          - img "HoneyBee Learning" [ref=e512]
          - generic [ref=e513]:
            - strong [ref=e514]:
              - emphasis [ref=e515]: HoneyBee
              - text: Learning
            - generic [ref=e516]: Personalised Kids Books
        - paragraph [ref=e517]: Personalised activity books, reusable wipe-and-learn workbooks, divine moral stories, ocean kits, reusable charts, and birthday return gifts handcrafted in Chennai.
        - paragraph [ref=e518]: 📍 Medavakkam, Chennai, Tamil Nadu 600100
        - link "Need help choosing? Send an enquiry →" [ref=e520] [cursor=pointer]:
          - /url: /enquiry.html
      - generic [ref=e521]:
        - heading "Collections" [level=4] [ref=e522]
        - link "Theme Based Books" [ref=e523] [cursor=pointer]:
          - /url: ""
        - link "Divine Story Books" [ref=e524] [cursor=pointer]:
          - /url: /divine-stories.html
        - link "Ocean Learning Kits" [ref=e525] [cursor=pointer]:
          - /url: /ocean-kits.html
        - link "Reusable Charts" [ref=e526] [cursor=pointer]:
          - /url: /charts.html
        - link "Birthday Return Gifts" [ref=e527] [cursor=pointer]:
          - /url: /return-gifts.html
        - link "All Products" [ref=e528] [cursor=pointer]:
          - /url: /products.html
      - generic [ref=e529]:
        - heading "Account & Help" [level=4] [ref=e530]
        - link "Sign In / Account" [ref=e531] [cursor=pointer]:
          - /url: /login.html?next=theme-books.html
        - link "My Profile & Bee Points" [ref=e532] [cursor=pointer]:
          - /url: /profile.html
        - link "My Orders" [ref=e533] [cursor=pointer]:
          - /url: /my-orders.html
        - link "Customer Reviews" [ref=e534] [cursor=pointer]:
          - /url: /reviews.html
        - link "Write a Review" [ref=e535] [cursor=pointer]:
          - /url: /write-review.html
        - link "Our Story" [ref=e536] [cursor=pointer]:
          - /url: /about.html
        - link "FAQ" [ref=e537] [cursor=pointer]:
          - /url: /faq.html
      - generic [ref=e538]:
        - heading "Contact & Hours" [level=4] [ref=e539]
        - link "support@honeybeelearning.co.in" [ref=e540] [cursor=pointer]:
          - /url: mailto:support@honeybeelearning.co.in
        - link "+91 88836 24873" [ref=e546] [cursor=pointer]:
          - /url: tel:+918883624873
        - link "@honeybee.learning.co ↗" [ref=e551] [cursor=pointer]:
          - /url: https://www.instagram.com/honeybee.learning.co
        - generic [ref=e557]: Mon–Sat · 9:00 AM – 8:00 PM IST
        - generic "Accepted payment methods after confirmation" [ref=e558]:
          - generic [ref=e559]: UPI
          - generic [ref=e560]: GPay
          - generic [ref=e561]: PhonePe
          - generic [ref=e562]: Bank Transfer
    - generic [ref=e564]:
      - generic [ref=e565]:
        - generic [ref=e566]: © 2027 HoneyBee Learning · Handcrafted with care for curious little minds.
        - link [ref=e567] [cursor=pointer]:
          - /url: https://vectariseanalytics.in/
          - generic [aria-hidden] [ref=e568]: ⚡
          - generic [ref=e569]:
            - text: Built & maintained by
            - strong [ref=e570]: Vectarise Analytics
          - generic [aria-hidden] [ref=e571]: ↗
      - generic [ref=e572]:
        - link "FAQ" [ref=e573] [cursor=pointer]:
          - /url: /faq.html
        - link "Our Story" [ref=e574] [cursor=pointer]:
          - /url: /about.html
        - link "Enquiries" [ref=e575] [cursor=pointer]:
          - /url: /enquiry.html
  - dialog "Shopping Cart" [ref=e576]:
    - generic [ref=e577]:
      - generic [ref=e578]:
        - heading "Your Cart" [level=3] [ref=e579]
        - text: 0 items
      - button "Close cart" [ref=e580] [cursor=pointer]: ✕
```

# Test source

```ts
  92  |       await route.fulfill({
  93  |         status: 200,
  94  |         contentType: 'application/json',
  95  |         body: 'null',
  96  |       });
  97  |     });
  98  |     await page.goto('/products/detail.html?slug=definitely-does-not-exist-e2e', {
  99  |       waitUntil: 'networkidle',
  100 |     });
  101 | 
  102 |     const root = page.locator('#pdDynamicRoot');
  103 |     await expect(root).toContainText(/product not found/i, { timeout: 15_000 });
  104 |     await expect(root.getByRole('link', { name: /browse all products/i })).toBeVisible();
  105 |     await expect(root.getByRole('button', { name: /retry/i })).toHaveCount(0);
  106 |   });
  107 | 
  108 |   test('dynamic product detail Retry button re-fetches and renders product when backend recovers', async ({
  109 |     page,
  110 |   }) => {
  111 |     let attempts = 0;
  112 |     await page.route(`https://${SUPABASE_HOST}/rest/v1/products**`, async (route) => {
  113 |       attempts += 1;
  114 |       if (attempts === 1) {
  115 |         await route.fulfill({
  116 |           status: 500,
  117 |           contentType: 'application/json',
  118 |           body: JSON.stringify({ message: 'Transient simulated HTTP 500' }),
  119 |         });
  120 |         return;
  121 |       }
  122 |       await route.fulfill({
  123 |         status: 200,
  124 |         contentType: 'application/json',
  125 |         body: JSON.stringify({
  126 |           id: '00000000-0000-4000-8000-000000000099',
  127 |           slug: 'e2e-retry-recovery-book',
  128 |           category_slug: 'charts',
  129 |           name: 'E2E Retry Recovery Chart',
  130 |           short_description: 'Recovered cleanly after Retry.',
  131 |           description: 'Rendered after mocked backend recovery.',
  132 |           base_price: 99,
  133 |           discount_price: null,
  134 |           is_active: true,
  135 |           is_archived: false,
  136 |           default_image_url: '/images/logo/logo.png',
  137 |           default_thumbnail_url: '/images/logo/logo.png',
  138 |           fallback_emoji: '📋',
  139 |           attributes: {},
  140 |           product_age_groups: [],
  141 |           product_variations: [],
  142 |           product_images: [],
  143 |           product_included_items: [],
  144 |         }),
  145 |       });
  146 |     });
  147 | 
  148 |     await page.goto('/products/detail.html?slug=e2e-retry-recovery-book', {
  149 |       waitUntil: 'networkidle',
  150 |     });
  151 | 
  152 |     const root = page.locator('#pdDynamicRoot');
  153 |     await expect(root).toContainText(/could not load product details|server error/i, {
  154 |       timeout: 15_000,
  155 |     });
  156 |     expect(attempts).toBe(1);
  157 | 
  158 |     await root.getByRole('button', { name: /retry/i }).click();
  159 | 
  160 |     await expect(root).toContainText('E2E Retry Recovery Chart', { timeout: 15_000 });
  161 |     await expect(root).toContainText('₹99');
  162 |     expect(attempts).toBe(2);
  163 |   });
  164 | 
  165 |   for (const target of [
  166 |     { name: 'products catalog', url: '/products.html', selector: '#productsGrid' },
  167 |     { name: 'theme books', url: '/theme-books.html', selector: '#tbGrid' },
  168 |     { name: 'divine stories', url: '/divine-stories.html', selector: '#divineGrid' },
  169 |     { name: 'ocean kits', url: '/ocean-kits.html', selector: '#okmGrid' },
  170 |     { name: 'return gifts', url: '/return-gifts.html', selector: '#rgGrid' },
  171 |   ]) {
  172 |     test(`${target.name} surfaces DB error instead of silent static fallback on HTTP 500`, async ({
  173 |       page,
  174 |     }, testInfo) => {
  175 |       testInfo.annotations.push({
  176 |         type: 'finding-category',
  177 |         description: 'Existing known fallback behaviour — expected to flag silent static fallback',
  178 |       });
  179 | 
  180 |       await injectSupabaseCatalog500(page);
  181 |       await page.goto(target.url, { waitUntil: 'networkidle' });
  182 |       await page.waitForTimeout(1000);
  183 | 
  184 |       const container = page.locator(target.selector);
  185 |       const text = (await container.textContent()) || '';
  186 |       const showsError = /could not load|unable to load|failed to load|database error|try again|retry/i.test(
  187 |         text,
  188 |       );
  189 |       expect(
  190 |         showsError,
  191 |         `FALLBACK FINDING on ${target.url}: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.`,
> 192 |       ).toBe(true);
      |         ^ Error: FALLBACK FINDING on /theme-books.html: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.
  193 |     });
  194 |   }
  195 | });
  196 | 
```