# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: database/failure-fallback.spec.ts >> Database Failure & Fallback Behavior >> return gifts surfaces DB error instead of silent static fallback on HTTP 500
- Location: e2e/database/failure-fallback.spec.ts:172:5

# Error details

```
Error: FALLBACK FINDING on /return-gifts.html: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.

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
          - /url: /login.html?next=return-gifts.html
          - generic [ref=e34]: Sign In
  - main [ref=e35]:
    - generic [ref=e37]:
      - generic [ref=e38]:
        - generic [ref=e39]: 🎁 Meaningful Party Favours
        - heading "Birthday Return Gift Packs" [level=1] [ref=e40]
        - paragraph [ref=e41]: Replace plastic toys with screen-free personalised activity books, stationery & custom thank-you cards that kids actually use and parents love!
        - generic [ref=e42]:
          - generic [ref=e43]: 🎉 12 Combo Packs
          - generic [ref=e44]: 💰 From ₹39 / Set
          - generic [ref=e45]: 📦 MOQ 10 Sets
          - generic [ref=e46]: ✍️ Custom Name Tags
        - generic [ref=e47]:
          - link "Browse All Packs ↓" [ref=e48] [cursor=pointer]:
            - /url: "#rg-packs"
          - link "Compare Packs" [ref=e49] [cursor=pointer]:
            - /url: "#rg-compare"
      - generic [ref=e50]:
        - button "Open 3D birthday return gift box preview" [ref=e51] [cursor=pointer]:
          - generic [aria-hidden]:
            - generic:
              - generic: 📄
              - generic: Activity Sheets
            - generic:
              - generic: ✏️
              - generic: Stationery
            - generic:
              - generic: 💌
              - generic: Name Tag
            - generic: ✨
            - generic: ⭐
            - generic: 🎉
          - generic [ref=e54]: ₹39–₹250
        - generic [ref=e80]:
          - generic [ref=e81]: 👆 Tap box to peek inside
          - generic [ref=e82]:
            - generic [ref=e83]: ✔ Custom Name Card
            - generic [ref=e84]: ✔ Ready for Parties
    - generic [ref=e86]:
      - generic [ref=e87]:
        - generic [ref=e88]: 🎨
        - generic [ref=e89]:
          - strong [ref=e90]: B/W & Colour Options
          - generic [ref=e91]: Match any party budget
      - generic [ref=e92]:
        - generic [ref=e93]: 🏷️
        - generic [ref=e94]:
          - strong [ref=e95]: Custom Thank-You Card
          - generic [ref=e96]: Included in every set
      - generic [ref=e97]:
        - generic [ref=e98]: 📦
        - generic [ref=e99]:
          - strong [ref=e100]: MOQ 10 Sets
          - generic [ref=e101]: Easy bulk quantities
      - generic [ref=e102]:
        - generic [ref=e103]: 🚚
        - generic [ref=e104]:
          - strong [ref=e105]: Pan-India Shipping
          - generic [ref=e106]: Handcrafted in Chennai
    - region "Build your custom return gift pack" [ref=e107]:
      - generic [ref=e108]:
        - generic [ref=e109]:
          - generic [ref=e110]: 🛠️ Confused What to Choose?
          - heading "Build Your Own Return Gift Pack" [level=2] [ref=e111]
          - paragraph [ref=e112]: Pick format, print type, themes & customisations from scratch — we'll instantly suggest the best matching combo and show transparent pricing.
        - generic [ref=e113]:
          - generic [ref=e114]:
            - generic [ref=e115]:
              - heading "1 Pack Basics" [level=3] [ref=e116]:
                - generic [ref=e117]: "1"
                - text: Pack Basics
              - generic [ref=e118]:
                - generic [ref=e119]:
                  - generic [ref=e120]: Activity Format
                  - combobox "Activity Format" [ref=e121]:
                    - option "A4 Activity Sheets (3 sheets)"
                    - option "A4 Activity Sheets (5 sheets)"
                    - option "A5 Activity Book (20 pages)" [selected]
                    - option "A5 Activity Book (24 pages)"
                    - option "Full Activity Book (30 pages)"
                    - option "Full Activity Book (35 pages)"
                    - option "Full Activity Book (40 pages)"
                - generic [ref=e122]:
                  - generic [ref=e123]: Print Type
                  - combobox "Print Type" [ref=e124]:
                    - option "Black & White (B/W)"
                    - option "Full Colour" [selected]
              - generic [ref=e125]:
                - generic [ref=e126]:
                  - generic [ref=e127]: Stationery Preference
                  - combobox "Stationery Preference" [ref=e128]:
                    - option "Pencil + Eraser"
                    - option "Pencil + Eraser + Sharpener"
                    - option "+ 10-Crayon Set" [selected]
                    - option "+ Scale & Crayons (Deluxe)"
                - generic [ref=e129]:
                  - generic [ref=e130]: Number of Packs (MOQ 10)
                  - spinbutton "Number of Packs (MOQ 10)" [ref=e131]: "15"
            - generic [ref=e132]:
              - generic [ref=e133]:
                - heading "2 Themes & Age Groups" [level=3] [ref=e134]:
                  - generic [ref=e135]: "2"
                  - text: Themes & Age Groups
                - generic [ref=e136]: 1 theme & 1 age group = ₹0
              - generic [ref=e137]:
                - generic [ref=e138]: Select Theme(s) (1 included free · +₹100 per extra theme)
                - generic [ref=e139]:
                  - button "Dino" [ref=e140] [cursor=pointer]
                  - button "Unicorn" [ref=e141] [cursor=pointer]
                  - button "Krishna" [ref=e142] [cursor=pointer]
                  - button "Space" [ref=e143] [cursor=pointer]
                  - button "Jungle" [ref=e144] [cursor=pointer]
                  - button "Princess" [ref=e145] [cursor=pointer]
                  - button "Ocean" [ref=e146] [cursor=pointer]
                  - button "Cars" [ref=e147] [cursor=pointer]
                  - button "Batman" [ref=e148] [cursor=pointer]
                  - button "Cocomelon" [ref=e149] [cursor=pointer]
                  - button "Dora" [ref=e150] [cursor=pointer]
                  - button "Butterfly" [ref=e151] [cursor=pointer]
                  - button "Murugan" [ref=e152] [cursor=pointer]
                  - button "Custom / Other" [ref=e153] [cursor=pointer]
              - generic [ref=e154]:
                - generic [ref=e155]: Select Age Group(s) (1 included free · +₹100 flat for 2+ age groups)
                - generic [ref=e156]:
                  - button "2–5 yrs" [ref=e157] [cursor=pointer]
                  - button "5–8 yrs" [ref=e158] [cursor=pointer]
                  - button "8–12 yrs" [ref=e159] [cursor=pointer]
            - generic [ref=e160]:
              - heading "3 Customisation Options" [level=3] [ref=e161]:
                - generic [ref=e162]: "3"
                - text: Customisation Options
              - generic [ref=e163]:
                - generic [ref=e164]:
                  - strong [ref=e165]: Included Free
                  - generic [ref=e166]: ₹0 EXTRA
                - generic [ref=e167]:
                  - generic [ref=e168]: Birthday Kid's Name (printed in book/sheets)
                  - textbox "Birthday Kid's Name (printed in book/sheets)" [ref=e169]:
                    - /placeholder: e.g. Aarav turns 5!
                - generic [ref=e170]:
                  - generic [ref=e171] [cursor=pointer]:
                    - checkbox "Include birthday kid's photo (optional — share after ordering)" [ref=e172]
                    - generic [ref=e173]: Include birthday kid's photo (optional — share after ordering)
                  - generic [ref=e174] [cursor=pointer]:
                    - checkbox "Customised thank-you card (included free)" [checked] [ref=e175]
                    - generic [ref=e176]: Customised thank-you card (included free)
              - generic [ref=e177]:
                - generic [ref=e178]:
                  - strong [ref=e179]: Optional Add-on Charge
                  - generic [ref=e180]: +₹25 / BOOK
                - generic [ref=e181] [cursor=pointer]:
                  - checkbox "Add each receiver kid's name on every book/pack (+₹25 per book)" [ref=e182]
                  - generic [ref=e183]:
                    - text: Add each
                    - strong [ref=e184]: receiver kid's name
                    - text: on every book/pack (+₹25 per book)
                - generic [ref=e185]:
                  - generic [ref=e186]: Party Date / Notes (optional)
                  - textbox "Party Date / Notes (optional)" [ref=e187]:
                    - /placeholder: e.g. Party on 18th May, pastel theme thank-you card
          - complementary [ref=e188]:
            - generic [ref=e189]: ✨ Best Matching Combo
            - generic [ref=e190]:
              - img "HoneyBee Mini Activity Pack" [ref=e191]
              - generic [ref=e192]:
                - heading "HoneyBee Mini Activity Pack" [level=4] [ref=e193]
                - paragraph [ref=e194]: 20-page A5 Colour personalised activity book · Pencil + eraser + sharpener · 10-crayon set
                - generic [ref=e195]: ₹99 / set · MOQ 10
            - generic [ref=e196]:
              - generic [ref=e197]: Estimated Pricing Breakdown
              - generic [ref=e198]:
                - generic [ref=e199]:
                  - generic [ref=e200]: HoneyBee Mini Activity Pack (15 × ₹99)
                  - strong [ref=e201]: ₹1,485
                - generic [ref=e202]:
                  - generic [ref=e203]: Birthday kid name / photo / thank-you card
                  - strong [ref=e204]: FREE (₹0)
              - generic [ref=e205]:
                - generic [ref=e206]: Estimated Order Total
                - strong [ref=e207]: ₹1,485
              - generic [ref=e208]: ≈ ₹99 per pack (incl. selected add-ons)
            - paragraph [ref=e209]: ℹ️ Base pack price goes into your Cart; any extra customisation charges (receiver names, extra themes, or 2+ age groups) are confirmed in your final quote before payment.
            - generic [ref=e210]:
              - button "Add Suggested Pack to Cart 🛒" [ref=e211] [cursor=pointer]
              - link "Share Requirements / Custom Quote →" [ref=e212] [cursor=pointer]:
                - /url: /enquiry.html?product=Return%20Gifts%20(Bulk)&subject=15%20Custom%20Return%20Gifts%20%E2%80%94%20HoneyBee%20Mini%20Activity%20Pack&message=Custom%20Return%20Gift%20Pack%20Request%3A%0ASuggested%20Pack%3A%20HoneyBee%20Mini%20Activity%20Pack%20(%E2%82%B999%2Fset)%0AQuantity%3A%2015%20packs%0AFormat%3A%20A5%20Book%20(20%20pages)%20%C2%B7%20Print%3A%20Colour%0AThemes%20(1)%3A%20Dino%0AAge%20Groups%20(1)%3A%202%E2%80%935%20yrs%0ABirthday%20Kid%20Name%3A%20To%20be%20shared%0ABirthday%20Kid%20Photo%3A%20No%0ACustomised%20Thank-You%20Card%3A%20Yes%20(free)%0AReceiver%20Kid%20Name%20per%20Book%20(%2B%E2%82%B925%2Fbook)%3A%20No%0AExtra%20Themes%20Fee%3A%20%E2%82%B90%20%7C%20Multi%20Age%20Group%20Fee%3A%20%E2%82%B90%0AEstimated%20Order%20Total%3A%20%E2%82%B91485
    - generic [ref=e214]:
      - generic [ref=e215]:
        - generic [ref=e216]: 🎈 Pick Your Budget
        - heading "Choose a Return Gift Combo" [level=2] [ref=e217]
        - paragraph [ref=e218]: Filter by price tier and add 10+ sets directly to your cart or customise each pack.
      - tablist "Filter return gifts by price tier" [ref=e219]:
        - tab "All Packs (12)" [selected] [ref=e220] [cursor=pointer]
        - tab "Under ₹50" [ref=e221] [cursor=pointer]
        - tab "Under ₹100" [ref=e222] [cursor=pointer]
        - tab "Under ₹200" [ref=e223] [cursor=pointer]
        - tab "Premium (₹200+)" [ref=e224] [cursor=pointer]
      - generic [ref=e225]:
        - article [ref=e226]:
          - generic [ref=e227]:
            - generic [ref=e228]: Under ₹50
            - generic [ref=e229]: B/W
            - img "HoneyBee Mini Fun Pack" [ref=e230]
          - generic [ref=e231]:
            - heading "HoneyBee Mini Fun Pack" [level=3] [ref=e232]
            - generic [ref=e233]:
              - strong [ref=e234]: ₹39
              - generic [ref=e235]: per set · MOQ 10
            - list [ref=e236]:
              - listitem [ref=e237]:
                - generic [ref=e238]: ✓
                - text: 3 A4 B/W personalised activity sheets
              - listitem [ref=e239]:
                - generic [ref=e240]: ✓
                - text: Pencil
              - listitem [ref=e241]:
                - generic [ref=e242]: ✓
                - text: Eraser
              - listitem [ref=e243]:
                - generic [ref=e244]: ✓
                - text: Thank-you card
              - listitem [ref=e245]:
                - generic [ref=e246]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e247]:
              - link "Customize" [ref=e248] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-fun-pack
              - link "Order (MOQ 10)" [ref=e249] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-fun-pack
        - article [ref=e250]:
          - generic [ref=e251]:
            - generic [ref=e252]: Under ₹50
            - generic [ref=e253]: Colour
            - img "HoneyBee Colour Fun Pack" [ref=e254]
          - generic [ref=e255]:
            - heading "HoneyBee Colour Fun Pack" [level=3] [ref=e256]
            - generic [ref=e257]:
              - strong [ref=e258]: ₹49
              - generic [ref=e259]: per set · MOQ 10
            - list [ref=e260]:
              - listitem [ref=e261]:
                - generic [ref=e262]: ✓
                - text: 3 A4 Colour personalised activity sheets
              - listitem [ref=e263]:
                - generic [ref=e264]: ✓
                - text: Pencil
              - listitem [ref=e265]:
                - generic [ref=e266]: ✓
                - text: Eraser
              - listitem [ref=e267]:
                - generic [ref=e268]: ✓
                - text: Thank-you card
              - listitem [ref=e269]:
                - generic [ref=e270]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e271]:
              - link "Customize" [ref=e272] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-colour-fun-pack
              - link "Order (MOQ 10)" [ref=e273] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-colour-fun-pack
        - article [ref=e274]:
          - generic [ref=e275]:
            - generic [ref=e276]: Under ₹75
            - generic [ref=e277]: B/W
            - img "HoneyBee Creative Pack" [ref=e278]
          - generic [ref=e279]:
            - heading "HoneyBee Creative Pack" [level=3] [ref=e280]
            - generic [ref=e281]:
              - strong [ref=e282]: ₹59
              - generic [ref=e283]: per set · MOQ 10
            - list [ref=e284]:
              - listitem [ref=e285]:
                - generic [ref=e286]: ✓
                - text: 5 A4 B/W personalised activity sheets
              - listitem [ref=e287]:
                - generic [ref=e288]: ✓
                - text: Pencil + eraser + sharpener
              - listitem [ref=e289]:
                - generic [ref=e290]: ✓
                - text: Thank-you card
              - listitem [ref=e291]:
                - generic [ref=e292]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e293]:
              - link "Customize" [ref=e294] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-pack
              - link "Order (MOQ 10)" [ref=e295] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-pack
        - article [ref=e296]:
          - generic [ref=e297]:
            - generic [ref=e298]: Under ₹75
            - generic [ref=e299]: Colour
            - img "HoneyBee Creative Fun Pack" [ref=e300]
          - generic [ref=e301]:
            - heading "HoneyBee Creative Fun Pack" [level=3] [ref=e302]
            - generic [ref=e303]:
              - strong [ref=e304]: ₹69
              - generic [ref=e305]: per set · MOQ 10
            - list [ref=e306]:
              - listitem [ref=e307]:
                - generic [ref=e308]: ✓
                - text: 5 A4 Colour personalised activity sheets
              - listitem [ref=e309]:
                - generic [ref=e310]: ✓
                - text: Pencil + eraser + sharpener
              - listitem [ref=e311]:
                - generic [ref=e312]: ✓
                - text: Thank-you card
              - listitem [ref=e313]:
                - generic [ref=e314]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e315]:
              - link "Customize" [ref=e316] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-fun-pack
              - link "Order (MOQ 10)" [ref=e317] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-fun-pack
        - article [ref=e318]:
          - generic [ref=e319]:
            - generic [ref=e320]: Under ₹100
            - generic [ref=e321]: B/W
            - img "HoneyBee Mini Practice Pack" [ref=e322]
          - generic [ref=e323]:
            - heading "HoneyBee Mini Practice Pack" [level=3] [ref=e324]
            - generic [ref=e325]:
              - strong [ref=e326]: ₹79
              - generic [ref=e327]: per set · MOQ 10
            - list [ref=e328]:
              - listitem [ref=e329]:
                - generic [ref=e330]: ✓
                - text: 20-page A5 B/W personalised activity book
              - listitem [ref=e331]:
                - generic [ref=e332]: ✓
                - text: Pencil + eraser + sharpener
              - listitem [ref=e333]:
                - generic [ref=e334]: ✓
                - text: 10-crayon set
              - listitem [ref=e335]:
                - generic [ref=e336]: ✓
                - text: Thank-you card
              - listitem [ref=e337]:
                - generic [ref=e338]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e339]:
              - link "Customize" [ref=e340] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-practice-pack
              - link "Order (MOQ 10)" [ref=e341] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-practice-pack
        - article [ref=e342]:
          - generic [ref=e343]:
            - generic [ref=e344]: Under ₹100
            - generic [ref=e345]: Colour
            - img "HoneyBee Mini Activity Pack" [ref=e346]
          - generic [ref=e347]:
            - heading "HoneyBee Mini Activity Pack" [level=3] [ref=e348]
            - generic [ref=e349]:
              - strong [ref=e350]: ₹99
              - generic [ref=e351]: per set · MOQ 10
            - list [ref=e352]:
              - listitem [ref=e353]:
                - generic [ref=e354]: ✓
                - text: 20-page A5 Colour personalised activity book
              - listitem [ref=e355]:
                - generic [ref=e356]: ✓
                - text: Pencil + eraser + sharpener
              - listitem [ref=e357]:
                - generic [ref=e358]: ✓
                - text: 10-crayon set
              - listitem [ref=e359]:
                - generic [ref=e360]: ✓
                - text: Thank-you card
              - listitem [ref=e361]:
                - generic [ref=e362]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e363]:
              - link "Customize" [ref=e364] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-activity-pack
              - link "Order (MOQ 10)" [ref=e365] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-activity-pack
        - article [ref=e366]:
          - generic [ref=e367]:
            - generic [ref=e368]: Under ₹100
            - generic [ref=e369]: B/W
            - img "HoneyBee Little Learner Pack" [ref=e370]
          - generic [ref=e371]:
            - heading "HoneyBee Little Learner Pack" [level=3] [ref=e372]
            - generic [ref=e373]:
              - strong [ref=e374]: ₹99
              - generic [ref=e375]: per set · MOQ 10
            - list [ref=e376]:
              - listitem [ref=e377]:
                - generic [ref=e378]: ✓
                - text: 24-page A5 B/W personalised activity book
              - listitem [ref=e379]:
                - generic [ref=e380]: ✓
                - text: Pencil + eraser + sharpener
              - listitem [ref=e381]:
                - generic [ref=e382]: ✓
                - text: 10-crayon set
              - listitem [ref=e383]:
                - generic [ref=e384]: ✓
                - text: Thank-you card
              - listitem [ref=e385]:
                - generic [ref=e386]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e387]:
              - link "Customize" [ref=e388] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-little-learner-pack
              - link "Order (MOQ 10)" [ref=e389] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-little-learner-pack
        - article [ref=e390]:
          - generic [ref=e391]:
            - generic [ref=e392]: Under ₹150
            - generic [ref=e393]: Colour
            - img "HoneyBee Little Learner Fun Pack" [ref=e394]
          - generic [ref=e395]:
            - heading "HoneyBee Little Learner Fun Pack" [level=3] [ref=e396]
            - generic [ref=e397]:
              - strong [ref=e398]: ₹109
              - generic [ref=e399]: per set · MOQ 10
            - list [ref=e400]:
              - listitem [ref=e401]:
                - generic [ref=e402]: ✓
                - text: 24-page A5 Colour personalised activity book
              - listitem [ref=e403]:
                - generic [ref=e404]: ✓
                - text: Pencil + eraser + sharpener
              - listitem [ref=e405]:
                - generic [ref=e406]: ✓
                - text: 10-crayon set
              - listitem [ref=e407]:
                - generic [ref=e408]: ✓
                - text: Thank-you card
              - listitem [ref=e409]:
                - generic [ref=e410]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e411]:
              - link "Customize" [ref=e412] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-little-learner-fun-pack
              - link "Order (MOQ 10)" [ref=e413] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-little-learner-fun-pack
        - article [ref=e414]:
          - generic [ref=e415]:
            - generic [ref=e416]: Under ₹150
            - generic [ref=e417]: B/W
            - img "HoneyBee Learning Gift Pack" [ref=e418]
          - generic [ref=e419]:
            - heading "HoneyBee Learning Gift Pack" [level=3] [ref=e420]
            - generic [ref=e421]:
              - strong [ref=e422]: ₹125
              - generic [ref=e423]: per set · MOQ 10
            - list [ref=e424]:
              - listitem [ref=e425]:
                - generic [ref=e426]: ✓
                - text: 30-page B/W personalised activity book
              - listitem [ref=e427]:
                - generic [ref=e428]: ✓
                - text: Pencil + eraser + sharpener + crayons
              - listitem [ref=e429]:
                - generic [ref=e430]: ✓
                - text: Thank-you card
              - listitem [ref=e431]:
                - generic [ref=e432]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e433]:
              - link "Customize" [ref=e434] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-learning-gift-pack
              - link "Order (MOQ 10)" [ref=e435] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-learning-gift-pack
        - article [ref=e436]:
          - generic [ref=e437]:
            - generic [ref=e438]: Under ₹200
            - generic [ref=e439]: Colour
            - img "HoneyBee Creative Gift Pack" [ref=e440]
          - generic [ref=e441]:
            - heading "HoneyBee Creative Gift Pack" [level=3] [ref=e442]
            - generic [ref=e443]:
              - strong [ref=e444]: ₹150
              - generic [ref=e445]: per set · MOQ 10
            - list [ref=e446]:
              - listitem [ref=e447]:
                - generic [ref=e448]: ✓
                - text: 30-page Colour personalised activity book
              - listitem [ref=e449]:
                - generic [ref=e450]: ✓
                - text: Pencil + eraser + sharpener + crayons
              - listitem [ref=e451]:
                - generic [ref=e452]: ✓
                - text: Thank-you card
              - listitem [ref=e453]:
                - generic [ref=e454]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e455]:
              - link "Customize" [ref=e456] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-gift-pack
              - link "Order (MOQ 10)" [ref=e457] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-gift-pack
        - article [ref=e458]:
          - generic [ref=e459]:
            - generic [ref=e460]: Under ₹200
            - generic [ref=e461]: B/W
            - img "HoneyBee Celebration Pack" [ref=e462]
          - generic [ref=e463]:
            - heading "HoneyBee Celebration Pack" [level=3] [ref=e464]
            - generic [ref=e465]:
              - strong [ref=e466]: ₹175
              - generic [ref=e467]: per set · MOQ 10
            - list [ref=e468]:
              - listitem [ref=e469]:
                - generic [ref=e470]: ✓
                - text: 35-page B/W personalised activity book
              - listitem [ref=e471]:
                - generic [ref=e472]: ✓
                - text: Pencil + eraser + sharpener + scale + crayons
              - listitem [ref=e473]:
                - generic [ref=e474]: ✓
                - text: Thank-you card
              - listitem [ref=e475]:
                - generic [ref=e476]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e477]:
              - link "Customize" [ref=e478] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-celebration-pack
              - link "Order (MOQ 10)" [ref=e479] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-celebration-pack
        - article [ref=e480]:
          - generic [ref=e481]:
            - generic [ref=e482]: Best Value
            - generic [ref=e483]: Colour
            - img "HoneyBee Premium Celebration Pack" [ref=e484]
          - generic [ref=e485]:
            - heading "HoneyBee Premium Celebration Pack" [level=3] [ref=e486]
            - generic [ref=e487]:
              - strong [ref=e488]: ₹250
              - generic [ref=e489]: per set · MOQ 10
            - list [ref=e490]:
              - listitem [ref=e491]:
                - generic [ref=e492]: ✓
                - text: 40-page Colour personalised activity book
              - listitem [ref=e493]:
                - generic [ref=e494]: ✓
                - text: Pencil + eraser + sharpener + scale + crayons
              - listitem [ref=e495]:
                - generic [ref=e496]: ✓
                - text: Thank-you card
              - listitem [ref=e497]:
                - generic [ref=e498]: ✓
                - text: Neatly packed as a ready-to-gift set
            - generic [ref=e499]:
              - link "Customize" [ref=e500] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-premium-celebration-pack
              - link "Order (MOQ 10)" [ref=e501] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-premium-celebration-pack
    - generic [ref=e503]:
      - generic [ref=e504]:
        - heading "Compare All Gift Packs" [level=2] [ref=e505]
        - paragraph [ref=e506]: Swipe sideways on mobile to compare print type, stationery, and pricing.
      - table [ref=e508]:
        - rowgroup [ref=e509]:
          - row [ref=e510]:
            - columnheader "Pack Name" [ref=e511]
            - columnheader "Main Activity" [ref=e512]
            - columnheader "Print" [ref=e513]
            - columnheader "MOQ" [ref=e514]
            - columnheader "Crayons" [ref=e515]
            - columnheader "Thank-You Card" [ref=e516]
            - columnheader "Price / Set" [ref=e517]
        - rowgroup [ref=e518]:
          - row [ref=e519]:
            - cell [ref=e520]:
              - link [ref=e521] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-fun-pack
                - strong [ref=e522]: 🐝 HoneyBee Mini Fun Pack
            - cell "3 A4 B/W personalised activity sheets" [ref=e523]
            - cell "B/W" [ref=e524]
            - cell "10 sets" [ref=e526]
            - cell "—" [ref=e527]
            - cell "✓" [ref=e528]
            - cell [ref=e529]:
              - strong [ref=e530]: ₹39
          - row [ref=e531]:
            - cell [ref=e532]:
              - link [ref=e533] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-colour-fun-pack
                - strong [ref=e534]: 🌈 HoneyBee Colour Fun Pack
            - cell "3 A4 Colour personalised activity sheets" [ref=e535]
            - cell "Colour" [ref=e536]
            - cell "10 sets" [ref=e538]
            - cell "—" [ref=e539]
            - cell "✓" [ref=e540]
            - cell [ref=e541]:
              - strong [ref=e542]: ₹49
          - row [ref=e543]:
            - cell [ref=e544]:
              - link [ref=e545] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-pack
                - strong [ref=e546]: 🎨 HoneyBee Creative Pack
            - cell "5 A4 B/W personalised activity sheets" [ref=e547]
            - cell "B/W" [ref=e548]
            - cell "10 sets" [ref=e550]
            - cell "—" [ref=e551]
            - cell "✓" [ref=e552]
            - cell [ref=e553]:
              - strong [ref=e554]: ₹59
          - row [ref=e555]:
            - cell [ref=e556]:
              - link [ref=e557] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-fun-pack
                - strong [ref=e558]: 🎨 HoneyBee Creative Fun Pack
            - cell "5 A4 Colour personalised activity sheets" [ref=e559]
            - cell "Colour" [ref=e560]
            - cell "10 sets" [ref=e562]
            - cell "—" [ref=e563]
            - cell "✓" [ref=e564]
            - cell [ref=e565]:
              - strong [ref=e566]: ₹69
          - row [ref=e567]:
            - cell [ref=e568]:
              - link [ref=e569] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-practice-pack
                - strong [ref=e570]: ✏️ HoneyBee Mini Practice Pack
            - cell "20-page A5 B/W personalised activity book" [ref=e571]
            - cell "B/W" [ref=e572]
            - cell "10 sets" [ref=e574]
            - cell "✓" [ref=e575]
            - cell "✓" [ref=e576]
            - cell [ref=e577]:
              - strong [ref=e578]: ₹79
          - row [ref=e579]:
            - cell [ref=e580]:
              - link [ref=e581] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-mini-activity-pack
                - strong [ref=e582]: 🌈 HoneyBee Mini Activity Pack
            - cell "20-page A5 Colour personalised activity book" [ref=e583]
            - cell "Colour" [ref=e584]
            - cell "10 sets" [ref=e586]
            - cell "✓" [ref=e587]
            - cell "✓" [ref=e588]
            - cell [ref=e589]:
              - strong [ref=e590]: ₹99
          - row [ref=e591]:
            - cell [ref=e592]:
              - link [ref=e593] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-little-learner-pack
                - strong [ref=e594]: ✏️ HoneyBee Little Learner Pack
            - cell "24-page A5 B/W personalised activity book" [ref=e595]
            - cell "B/W" [ref=e596]
            - cell "10 sets" [ref=e598]
            - cell "✓" [ref=e599]
            - cell "✓" [ref=e600]
            - cell [ref=e601]:
              - strong [ref=e602]: ₹99
          - row [ref=e603]:
            - cell [ref=e604]:
              - link [ref=e605] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-little-learner-fun-pack
                - strong [ref=e606]: ✏️ HoneyBee Little Learner Fun Pack
            - cell "24-page A5 Colour personalised activity book" [ref=e607]
            - cell "Colour" [ref=e608]
            - cell "10 sets" [ref=e610]
            - cell "✓" [ref=e611]
            - cell "✓" [ref=e612]
            - cell [ref=e613]:
              - strong [ref=e614]: ₹109
          - row [ref=e615]:
            - cell [ref=e616]:
              - link [ref=e617] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-learning-gift-pack
                - strong [ref=e618]: 🐝 HoneyBee Learning Gift Pack
            - cell "30-page B/W personalised activity book" [ref=e619]
            - cell "B/W" [ref=e620]
            - cell "10 sets" [ref=e622]
            - cell "✓" [ref=e623]
            - cell "✓" [ref=e624]
            - cell [ref=e625]:
              - strong [ref=e626]: ₹125
          - row [ref=e627]:
            - cell [ref=e628]:
              - link [ref=e629] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-creative-gift-pack
                - strong [ref=e630]: 🎨 HoneyBee Creative Gift Pack
            - cell "30-page Colour personalised activity book" [ref=e631]
            - cell "Colour" [ref=e632]
            - cell "10 sets" [ref=e634]
            - cell "✓" [ref=e635]
            - cell "✓" [ref=e636]
            - cell [ref=e637]:
              - strong [ref=e638]: ₹150
          - row [ref=e639]:
            - cell [ref=e640]:
              - link [ref=e641] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-celebration-pack
                - strong [ref=e642]: 🎁 HoneyBee Celebration Pack
            - cell "35-page B/W personalised activity book" [ref=e643]
            - cell "B/W" [ref=e644]
            - cell "10 sets" [ref=e646]
            - cell "✓" [ref=e647]
            - cell "✓" [ref=e648]
            - cell [ref=e649]:
              - strong [ref=e650]: ₹175
          - row [ref=e651]:
            - cell [ref=e652]:
              - link [ref=e653] [cursor=pointer]:
                - /url: /products/detail.html?slug=honeybee-premium-celebration-pack
                - strong [ref=e654]: 🌈 HoneyBee Premium Celebration Pack
            - cell "40-page Colour personalised activity book" [ref=e655]
            - cell "Colour" [ref=e656]
            - cell "10 sets" [ref=e658]
            - cell "✓" [ref=e659]
            - cell "✓" [ref=e660]
            - cell [ref=e661]:
              - strong [ref=e662]: ₹250
    - generic [ref=e664]:
      - heading "Frequently Asked Questions" [level=2] [ref=e666]
      - generic [ref=e667]:
        - group [ref=e668]:
          - generic "What is the minimum order quantity (MOQ)? +" [ref=e669] [cursor=pointer]
        - group [ref=e670]:
          - generic "How far in advance should I order for a birthday party? +" [ref=e671] [cursor=pointer]
        - group [ref=e672]:
          - generic "Can I include the birthday child's name on every pack? +" [ref=e673] [cursor=pointer]
    - generic [ref=e675]:
      - generic [ref=e676]:
        - generic [ref=e677]:
          - generic [ref=e678]: ▶ Real YouTube Shorts
          - heading "🎁 Return Gift Customer Video Reviews" [level=2] [ref=e679]
          - paragraph [ref=e680]: Watch 11 real unboxing & party review Shorts shared by happy parents.
        - generic "Scroll video reviews" [ref=e681]:
          - button "Previous videos" [ref=e682] [cursor=pointer]: ‹
          - button "Next videos" [ref=e683] [cursor=pointer]: ›
      - generic [ref=e684]:
        - article [ref=e685]:
          - 'button "Play Return Gift Review #1" [ref=e687] [cursor=pointer]':
            - 'img "Return Gift Review #1" [ref=e688]'
            - generic [ref=e693]: 🎁 Return Gift
          - generic [ref=e694]:
            - strong [ref=e695]: "Return Gift Review #1"
            - link "YouTube ↗" [ref=e696] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/0aZpP4gTHiE
        - article [ref=e697]:
          - 'button "Play Return Gift Review #2" [ref=e699] [cursor=pointer]':
            - 'img "Return Gift Review #2" [ref=e700]'
            - generic [ref=e705]: 🎁 Return Gift
          - generic [ref=e706]:
            - strong [ref=e707]: "Return Gift Review #2"
            - link "YouTube ↗" [ref=e708] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/2VoBebNqPpc
        - article [ref=e709]:
          - 'button "Play Return Gift Review #3" [ref=e711] [cursor=pointer]':
            - 'img "Return Gift Review #3" [ref=e712]'
            - generic [ref=e717]: 🎁 Return Gift
          - generic [ref=e718]:
            - strong [ref=e719]: "Return Gift Review #3"
            - link "YouTube ↗" [ref=e720] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/kgNsK4Y71eY
        - article [ref=e721]:
          - 'button "Play Return Gift Review #4" [ref=e723] [cursor=pointer]':
            - 'img "Return Gift Review #4" [ref=e724]'
            - generic [ref=e729]: 🎁 Return Gift
          - generic [ref=e730]:
            - strong [ref=e731]: "Return Gift Review #4"
            - link "YouTube ↗" [ref=e732] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/zCsOVpstmk4
        - article [ref=e733]:
          - 'button "Play Return Gift Review #5" [ref=e735] [cursor=pointer]':
            - 'img "Return Gift Review #5" [ref=e736]'
            - generic [ref=e741]: 🎁 Return Gift
          - generic [ref=e742]:
            - strong [ref=e743]: "Return Gift Review #5"
            - link "YouTube ↗" [ref=e744] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/yvRJl-nvv-g
        - article [ref=e745]:
          - 'button "Play Return Gift Review #6" [ref=e747] [cursor=pointer]':
            - 'img "Return Gift Review #6" [ref=e748]'
            - generic [ref=e753]: 🎁 Return Gift
          - generic [ref=e754]:
            - strong [ref=e755]: "Return Gift Review #6"
            - link "YouTube ↗" [ref=e756] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/O-8jGe9vynk
        - article [ref=e757]:
          - 'button "Play Return Gift Review #7" [ref=e759] [cursor=pointer]':
            - 'img "Return Gift Review #7" [ref=e760]'
            - generic [ref=e765]: 🎁 Return Gift
          - generic [ref=e766]:
            - strong [ref=e767]: "Return Gift Review #7"
            - link "YouTube ↗" [ref=e768] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/dH9_ns0CLjk
        - article [ref=e769]:
          - 'button "Play Return Gift Review #8" [ref=e771] [cursor=pointer]':
            - 'img "Return Gift Review #8" [ref=e772]'
            - generic [ref=e777]: 🎁 Return Gift
          - generic [ref=e778]:
            - strong [ref=e779]: "Return Gift Review #8"
            - link "YouTube ↗" [ref=e780] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/my8oIZYbmOw
        - article [ref=e781]:
          - 'button "Play Return Gift Review #9" [ref=e783] [cursor=pointer]':
            - 'img "Return Gift Review #9" [ref=e784]'
            - generic [ref=e789]: 🎁 Return Gift
          - generic [ref=e790]:
            - strong [ref=e791]: "Return Gift Review #9"
            - link "YouTube ↗" [ref=e792] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/l6y6VHFkfHY
        - article [ref=e793]:
          - 'button "Play Return Gift Review #10" [ref=e795] [cursor=pointer]':
            - 'img "Return Gift Review #10" [ref=e796]'
            - generic [ref=e801]: 🎁 Return Gift
          - generic [ref=e802]:
            - strong [ref=e803]: "Return Gift Review #10"
            - link "YouTube ↗" [ref=e804] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/xx4IcJCMcec
        - article [ref=e805]:
          - 'button "Play Return Gift Review #11" [ref=e807] [cursor=pointer]':
            - 'img "Return Gift Review #11" [ref=e808]'
            - generic [ref=e813]: 🎁 Return Gift
          - generic [ref=e814]:
            - strong [ref=e815]: "Return Gift Review #11"
            - link "YouTube ↗" [ref=e816] [cursor=pointer]:
              - /url: https://www.youtube.com/shorts/IXmmV0lTXj0
  - contentinfo [ref=e817]:
    - generic [ref=e820]:
      - generic [ref=e821]:
        - generic [aria-hidden] [ref=e822]: 🎨
        - generic [ref=e823]:
          - strong [ref=e824]: Handcrafted in Chennai
          - generic [ref=e825]: Made with love & care
      - generic [ref=e826]:
        - generic [aria-hidden] [ref=e827]: 🚚
        - generic [ref=e828]:
          - strong [ref=e829]: Pan-India Delivery
          - generic [ref=e830]: Tracked doorstep shipping
      - generic [ref=e831]:
        - generic [aria-hidden] [ref=e832]: ✨
        - generic [ref=e833]:
          - strong [ref=e834]: Personalised Editions
          - generic [ref=e835]: Name & photo covers
      - generic [ref=e836]:
        - generic [aria-hidden] [ref=e837]: 🐝
        - generic [ref=e838]:
          - strong [ref=e839]: Earn Bee Points
          - generic [ref=e840]: Save on every order
    - generic [ref=e841]:
      - generic [ref=e842]:
        - link "HoneyBee Learning HoneyBee Learning Personalised Kids Books" [ref=e843] [cursor=pointer]:
          - /url: /
          - img "HoneyBee Learning" [ref=e844]
          - generic [ref=e845]:
            - strong [ref=e846]:
              - emphasis [ref=e847]: HoneyBee
              - text: Learning
            - generic [ref=e848]: Personalised Kids Books
        - paragraph [ref=e849]: Personalised activity books, reusable wipe-and-learn workbooks, divine moral stories, ocean kits, reusable charts, and birthday return gifts handcrafted in Chennai.
        - paragraph [ref=e850]: 📍 Medavakkam, Chennai, Tamil Nadu 600100
        - link "Need help choosing? Send an enquiry →" [ref=e852] [cursor=pointer]:
          - /url: /enquiry.html
      - generic [ref=e853]:
        - heading "Collections" [level=4] [ref=e854]
        - link "Theme Based Books" [ref=e855] [cursor=pointer]:
          - /url: /theme-books.html
        - link "Divine Story Books" [ref=e856] [cursor=pointer]:
          - /url: /divine-stories.html
        - link "Ocean Learning Kits" [ref=e857] [cursor=pointer]:
          - /url: /ocean-kits.html
        - link "Reusable Charts" [ref=e858] [cursor=pointer]:
          - /url: /charts.html
        - link "Birthday Return Gifts" [ref=e859] [cursor=pointer]:
          - /url: ""
        - link "All Products" [ref=e860] [cursor=pointer]:
          - /url: /products.html
      - generic [ref=e861]:
        - heading "Account & Help" [level=4] [ref=e862]
        - link "Sign In / Account" [ref=e863] [cursor=pointer]:
          - /url: /login.html?next=return-gifts.html
        - link "My Profile & Bee Points" [ref=e864] [cursor=pointer]:
          - /url: /profile.html
        - link "My Orders" [ref=e865] [cursor=pointer]:
          - /url: /my-orders.html
        - link "Customer Reviews" [ref=e866] [cursor=pointer]:
          - /url: /reviews.html
        - link "Write a Review" [ref=e867] [cursor=pointer]:
          - /url: /write-review.html
        - link "Our Story" [ref=e868] [cursor=pointer]:
          - /url: /about.html
        - link "FAQ" [ref=e869] [cursor=pointer]:
          - /url: /faq.html
      - generic [ref=e870]:
        - heading "Contact & Hours" [level=4] [ref=e871]
        - link "support@honeybeelearning.co.in" [ref=e872] [cursor=pointer]:
          - /url: mailto:support@honeybeelearning.co.in
        - link "+91 88836 24873" [ref=e878] [cursor=pointer]:
          - /url: tel:+918883624873
        - link "@honeybee.learning.co ↗" [ref=e883] [cursor=pointer]:
          - /url: https://www.instagram.com/honeybee.learning.co
        - generic [ref=e889]: Mon–Sat · 9:00 AM – 8:00 PM IST
        - generic "Accepted payment methods after confirmation" [ref=e890]:
          - generic [ref=e891]: UPI
          - generic [ref=e892]: GPay
          - generic [ref=e893]: PhonePe
          - generic [ref=e894]: Bank Transfer
    - generic [ref=e896]:
      - generic [ref=e897]:
        - generic [ref=e898]: © 2027 HoneyBee Learning · Handcrafted with care for curious little minds.
        - link [ref=e899] [cursor=pointer]:
          - /url: https://vectariseanalytics.in/
          - generic [aria-hidden] [ref=e900]: ⚡
          - generic [ref=e901]:
            - text: Built & maintained by
            - strong [ref=e902]: Vectarise Analytics
          - generic [aria-hidden] [ref=e903]: ↗
      - generic [ref=e904]:
        - link "FAQ" [ref=e905] [cursor=pointer]:
          - /url: /faq.html
        - link "Our Story" [ref=e906] [cursor=pointer]:
          - /url: /about.html
        - link "Enquiries" [ref=e907] [cursor=pointer]:
          - /url: /enquiry.html
  - dialog "Shopping Cart" [ref=e908]:
    - generic [ref=e909]:
      - generic [ref=e910]:
        - heading "Your Cart" [level=3] [ref=e911]
        - text: 0 items
      - button "Close cart" [ref=e912] [cursor=pointer]: ✕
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
      |         ^ Error: FALLBACK FINDING on /return-gifts.html: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.
  193 |     });
  194 |   }
  195 | });
  196 | 
```