# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: database/failure-fallback.spec.ts >> Database Failure & Fallback Behavior >> divine stories surfaces DB error instead of silent static fallback on HTTP 500
- Location: e2e/database/failure-fallback.spec.ts:172:5

# Error details

```
Error: FALLBACK FINDING on /divine-stories.html: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.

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
          - /url: /login.html?next=divine-stories.html
          - generic [ref=e34]: Sign In
  - main [ref=e35]:
    - generic [ref=e38]:
      - generic [ref=e39]: 🪔 Personalised Bedtime Stories
      - heading "Divine Story Books" [level=1] [ref=e40]
      - paragraph [ref=e41]:
        - text: Gentle bedtime tales where beloved deities and blessings speak
        - strong [ref=e42]: your child's name
        - text: — inspiring courage, kindness, gratitude, peace, and wisdom every night.
      - generic [ref=e43]:
        - generic [ref=e44]: 📚 14 Story Books
        - generic [ref=e45]: Std ₹75 · Cust ₹90
        - generic [ref=e46]: 🎯 Ages 2–10 Years
        - generic [ref=e47]: ✨ Optional Photo
      - generic [ref=e48]:
        - link "Explore Stories ↓" [ref=e49] [cursor=pointer]:
          - /url: "#ds-catalog"
        - link "View in Catalog" [ref=e50] [cursor=pointer]:
          - /url: /products.html?category=divine_stories
    - generic [ref=e56]:
      - generic [ref=e57]:
        - generic [ref=e58]: ✨
        - generic [ref=e59]:
          - strong [ref=e60]: Child's Name Inside
          - generic [ref=e61]: Personalised story bonding
      - generic [ref=e62]:
        - generic [ref=e63]: 💛
        - generic [ref=e64]:
          - strong [ref=e65]: Moral Values
          - generic [ref=e66]: Courage, peace & gratitude
      - generic [ref=e67]:
        - generic [ref=e68]: 🌍
        - generic [ref=e69]:
          - strong [ref=e70]: All Traditions
          - generic [ref=e71]: Inclusive family collection
      - generic [ref=e72]:
        - generic [ref=e73]: 🚚
        - generic [ref=e74]:
          - strong [ref=e75]: From ₹75 per Book
          - generic [ref=e76]: Std ₹75 · Cust ₹90
    - region "Interactive animated story preview" [ref=e77]:
      - generic [ref=e79]:
        - generic [ref=e80]:
          - generic [ref=e81]: 📖 Live Story Preview
          - heading "Watch How the Story Speaks to Your Child" [level=2] [ref=e82]
          - paragraph [ref=e83]:
            - text: Type your child's name, pick a deity, and tap
            - strong [ref=e84]: Auto Play
            - text: to preview the magic!
        - generic [ref=e85]:
          - generic [ref=e86]:
            - generic [ref=e87]: "Child's Name:"
            - textbox "Child's Name:" [ref=e88]:
              - /placeholder: e.g. Aarav, Diya…
          - group "Choose a story" [ref=e89]:
            - button "🪈 Krishna" [ref=e90] [cursor=pointer]
            - button "🐘 Ganesha" [ref=e91] [cursor=pointer]
            - button "🙏 Hanuman" [ref=e92] [cursor=pointer]
            - button "🎵 Saraswati" [ref=e93] [cursor=pointer]
            - button "⚡ Murugan" [ref=e94] [cursor=pointer]
            - button "💫 Vishnu" [ref=e95] [cursor=pointer]
        - generic [ref=e96]:
          - generic [ref=e97]: Scene 1 / 5
          - generic [aria-hidden]:
            - generic: 🪈
            - generic: ✨
            - generic: 🌟
            - generic: 💛
          - generic [ref=e98]:
            - generic [ref=e99]:
              - generic [ref=e100]: 🪈
              - strong [ref=e101]: Krishna
            - generic [ref=e102]:
              - generic [ref=e103]: little one, come! Let me tell you something very special today.
              - generic [ref=e104]: “Oh! What is it, Krishna?”
            - generic [ref=e105]:
              - generic [ref=e106]: 😀
              - strong [ref=e107]: Your Child
        - generic "Story progress" [ref=e108]:
          - button "Scene 1" [ref=e109] [cursor=pointer]
          - button "Scene 2" [ref=e110] [cursor=pointer]
          - button "Scene 3" [ref=e111] [cursor=pointer]
          - button "Scene 4" [ref=e112] [cursor=pointer]
          - button "Scene 5" [ref=e113] [cursor=pointer]
        - generic [ref=e114]:
          - button "◀ Prev" [ref=e115] [cursor=pointer]
          - button "▶ Auto Play" [ref=e116] [cursor=pointer]
          - button "Next ▶" [ref=e117] [cursor=pointer]
          - link "Order This Book — From ₹75 →" [ref=e118] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-001
    - generic [ref=e120]:
      - generic [ref=e121]:
        - generic [ref=e122]: 🌟 Browse by Series
        - heading "Choose Your Bedtime Story" [level=2] [ref=e123]
        - paragraph [ref=e124]: Tap any story to personalise with your child's name or add straight to your cart.
      - tablist "Filter divine stories by series" [ref=e125]:
        - button "All Stories" [ref=e126] [cursor=pointer]
      - generic [ref=e127]:
        - article [ref=e128]:
          - link "Krishna & Your Child — A Story of Joy & Friendship 🪈 Krishna From ₹75" [ref=e129] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-001
            - img "Krishna & Your Child — A Story of Joy & Friendship" [ref=e130]
            - generic [ref=e131]: 🪈 Krishna
            - generic [ref=e132]: From ₹75
          - generic [ref=e133]:
            - heading "Krishna & Your Child — A Story of Joy & Friendship" [level=3] [ref=e134]
            - paragraph [ref=e135]: Lord Krishna plays his flute and calls your child by name, taking them on a joyful Vrindavan adventure full of friendship, music and magic.
            - generic [ref=e136]: "🎶 Teaches: Joy & Friendship"
            - generic [ref=e137]:
              - link "Details" [ref=e138] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-001
              - link "Order →" [ref=e139] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-001
        - article [ref=e140]:
          - link "Ganesha Blesses Your Child's Every New Beginning 🐘 Ganesha From ₹75" [ref=e141] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-002
            - img "Ganesha Blesses Your Child's Every New Beginning" [ref=e142]
            - generic [ref=e143]: 🐘 Ganesha
            - generic [ref=e144]: From ₹75
          - generic [ref=e145]:
            - heading "Ganesha Blesses Your Child's Every New Beginning" [level=3] [ref=e146]
            - paragraph [ref=e147]: Lord Ganesha taps your child's shoulder and speaks their name — reminding them that every new beginning is filled with possibilities and blessings.
            - generic [ref=e148]: "🌟 Teaches: Wisdom & New Beginnings"
            - generic [ref=e149]:
              - link "Details" [ref=e150] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-002
              - link "Order →" [ref=e151] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-002
        - article [ref=e152]:
          - link "Hanuman Gives Your Child the Strength to Never Give Up 🙏 Hanuman From ₹75" [ref=e153] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-003
            - img "Hanuman Gives Your Child the Strength to Never Give Up" [ref=e154]
            - generic [ref=e155]: 🙏 Hanuman
            - generic [ref=e156]: From ₹75
          - generic [ref=e157]:
            - heading "Hanuman Gives Your Child the Strength to Never Give Up" [level=3] [ref=e158]
            - paragraph [ref=e159]: Hanuman stretches out his mighty hand and calls your child by name — filling them with courage, determination and the belief that they can overcome anything.
            - generic [ref=e160]: "💪 Teaches: Courage & Devotion"
            - generic [ref=e161]:
              - link "Details" [ref=e162] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-003
              - link "Order →" [ref=e163] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-003
        - article [ref=e164]:
          - link "Kali Maa Gives Your Child Fearless Strength 🌺 Kali From ₹75" [ref=e165] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-004
            - img "Kali Maa Gives Your Child Fearless Strength" [ref=e166]
            - generic [ref=e167]: 🌺 Kali
            - generic [ref=e168]: From ₹75
          - generic [ref=e169]:
            - heading "Kali Maa Gives Your Child Fearless Strength" [level=3] [ref=e170]
            - paragraph [ref=e171]: Maa Kali reaches out to your child by name, wrapping them in her divine protection and teaching them that inner strength and fearlessness conquer all fears.
            - generic [ref=e172]: "⚡ Teaches: Fearlessness & Inner Power"
            - generic [ref=e173]:
              - link "Details" [ref=e174] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-004
              - link "Order →" [ref=e175] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-004
        - article [ref=e176]:
          - link "Saraswati Whispers Your Child's Name & Sparks Their Genius 🎵 Saraswati From ₹75" [ref=e177] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-005
            - img "Saraswati Whispers Your Child's Name & Sparks Their Genius" [ref=e178]
            - generic [ref=e179]: 🎵 Saraswati
            - generic [ref=e180]: From ₹75
          - generic [ref=e181]:
            - heading "Saraswati Whispers Your Child's Name & Sparks Their Genius" [level=3] [ref=e182]
            - paragraph [ref=e183]: Goddess Saraswati sits beside your child and whispers their name, sparking a love for learning, music and the gift of knowledge.
            - generic [ref=e184]: "📚 Teaches: Wisdom & Knowledge"
            - generic [ref=e185]:
              - link "Details" [ref=e186] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-005
              - link "Order →" [ref=e187] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-005
        - article [ref=e188]:
          - link "Siva Shows Your Child the Way of Peace 🕉️ Siva From ₹75" [ref=e189] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-006
            - img "Siva Shows Your Child the Way of Peace" [ref=e190]
            - generic [ref=e191]: 🕉️ Siva
            - generic [ref=e192]: From ₹75
          - generic [ref=e193]:
            - heading "Siva Shows Your Child the Way of Peace" [level=3] [ref=e194]
            - paragraph [ref=e195]: Lord Siva opens his eyes and calls your child's name, teaching them that true peace and power come from stillness, kindness, and a calm heart.
            - generic [ref=e196]: "☮️ Teaches: Calm & Inner Peace"
            - generic [ref=e197]:
              - link "Details" [ref=e198] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-006
              - link "Order →" [ref=e199] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-006
        - article [ref=e200]:
          - link "Lakshmi Brings Your Child Abundance & Gratitude 🪷 Lakshmi From ₹75" [ref=e201] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-007
            - img "Lakshmi Brings Your Child Abundance & Gratitude" [ref=e202]
            - generic [ref=e203]: 🪷 Lakshmi
            - generic [ref=e204]: From ₹75
          - generic [ref=e205]:
            - heading "Lakshmi Brings Your Child Abundance & Gratitude" [level=3] [ref=e206]
            - paragraph [ref=e207]: Goddess Lakshmi steps off her lotus and sprinkles golden blessings, teaching your child the magic of gratitude, sharing, and a giving heart.
            - generic [ref=e208]: "✨ Teaches: Gratitude & Generosity"
            - generic [ref=e209]:
              - link "Details" [ref=e210] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-007
              - link "Order →" [ref=e211] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-007
        - article [ref=e212]:
          - link "Murugan Guides Your Child to Victory ⚡ Murugan From ₹75" [ref=e213] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-008
            - img "Murugan Guides Your Child to Victory" [ref=e214]
            - generic [ref=e215]: ⚡ Murugan
            - generic [ref=e216]: From ₹75
          - generic [ref=e217]:
            - heading "Murugan Guides Your Child to Victory" [level=3] [ref=e218]
            - paragraph [ref=e219]: Lord Murugan rides his peacock and calls your child's name, taking them on a Tamil legend adventure filled with determination and the sweetness of victory.
            - generic [ref=e220]: "🏆 Teaches: Determination & Victory"
            - generic [ref=e221]:
              - link "Details" [ref=e222] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-008
              - link "Order →" [ref=e223] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-008
        - article [ref=e224]:
          - link "Vishnu Protects Your Child Across Every World 💫 Vishnu From ₹75" [ref=e225] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-009
            - img "Vishnu Protects Your Child Across Every World" [ref=e226]
            - generic [ref=e227]: 💫 Vishnu
            - generic [ref=e228]: From ₹75
          - generic [ref=e229]:
            - heading "Vishnu Protects Your Child Across Every World" [level=3] [ref=e230]
            - paragraph [ref=e231]: Lord Vishnu descends from Vaikuntha and calls your child's name — teaching them that righteousness, kindness and truth always protect those with a good heart.
            - generic [ref=e232]: "⭐ Teaches: Protection & Dharma"
            - generic [ref=e233]:
              - link "Details" [ref=e234] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-009
              - link "Order →" [ref=e235] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-009
        - article [ref=e236]:
          - link "Karuppa's Gentle Blessing — Stories of Fairness & Listening 🐎 Karuppa From ₹75" [ref=e237] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-010
            - img "Karuppa's Gentle Blessing — Stories of Fairness & Listening" [ref=e238]
            - generic [ref=e239]: 🐎 Karuppa
            - generic [ref=e240]: From ₹75
          - generic [ref=e241]:
            - heading "Karuppa's Gentle Blessing — Stories of Fairness & Listening" [level=3] [ref=e242]
            - paragraph [ref=e243]: Karuppasamy gently shares his name-woven bedtime tales with your child — teaching fairness, caring listening and brave hearts.
            - generic [ref=e244]: "⚖️ Teaches: Fairness, Listening & Courage"
            - generic [ref=e245]:
              - link "Details" [ref=e246] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-010
              - link "Order →" [ref=e247] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-010
        - article [ref=e248]:
          - link "Santa's Gentle Blessing — Peaceful Tales of Patience & Joy 🎅 Santa From ₹75" [ref=e249] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-011
            - img "Santa's Gentle Blessing — Peaceful Tales of Patience & Joy" [ref=e250]
            - generic [ref=e251]: 🎅 Santa
            - generic [ref=e252]: From ₹75
          - generic [ref=e253]:
            - heading "Santa's Gentle Blessing — Peaceful Tales of Patience & Joy" [level=3] [ref=e254]
            - paragraph [ref=e255]: Santa Claus calls your child by name with cosy festive bedtime stories — teaching patience, joy, courage and kindness all year round.
            - generic [ref=e256]: "🎁 Teaches: Patience, Kindness & Hope"
            - generic [ref=e257]:
              - link "Details" [ref=e258] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-011
              - link "Order →" [ref=e259] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-011
        - article [ref=e260]:
          - link "Allah's Gentle Blessing — Kindness, Hope & Peaceful Sleep 🌙 Allah From ₹75" [ref=e261] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-012
            - img "Allah's Gentle Blessing — Kindness, Hope & Peaceful Sleep" [ref=e262]
            - generic [ref=e263]: 🌙 Allah
            - generic [ref=e264]: From ₹75
          - generic [ref=e265]:
            - heading "Allah's Gentle Blessing — Kindness, Hope & Peaceful Sleep" [level=3] [ref=e266]
            - paragraph [ref=e267]: Gentle bedtime stories woven with your child's name — inspiring kindness to neighbours, hopefulness, gratitude and trust in Allah.
            - generic [ref=e268]: "🤲 Teaches: Kindness, Trust & Gratitude"
            - generic [ref=e269]:
              - link "Details" [ref=e270] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-012
              - link "Order →" [ref=e271] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-012
        - article [ref=e272]:
          - link "Jesus Christ's Gentle Blessing — Love, Wisdom & Peace ✝️ Jesus From ₹75" [ref=e273] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-013
            - img "Jesus Christ's Gentle Blessing — Love, Wisdom & Peace" [ref=e274]
            - generic [ref=e275]: ✝️ Jesus
            - generic [ref=e276]: From ₹75
          - generic [ref=e277]:
            - heading "Jesus Christ's Gentle Blessing — Love, Wisdom & Peace" [level=3] [ref=e278]
            - paragraph [ref=e279]: Jesus smiles and shares gentle parables with your child by name — nurturing wisdom, honesty, obedience and peaceful sleep.
            - generic [ref=e280]: "🕊️ Teaches: Wisdom, Kindness & Obedience"
            - generic [ref=e281]:
              - link "Details" [ref=e282] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-013
              - link "Order →" [ref=e283] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-013
        - article [ref=e284]:
          - link "Ayyappa's Gentle Blessing — Peaceful Tales for Sweet Dreams 🪔 Ayyappa From ₹75" [ref=e285] [cursor=pointer]:
            - /url: /products/detail.html?slug=ds-014
            - img "Ayyappa's Gentle Blessing — Peaceful Tales for Sweet Dreams" [ref=e286]
            - generic [ref=e287]: 🪔 Ayyappa
            - generic [ref=e288]: From ₹75
          - generic [ref=e289]:
            - heading "Ayyappa's Gentle Blessing — Peaceful Tales for Sweet Dreams" [level=3] [ref=e290]
            - paragraph [ref=e291]: Lord Ayyappa guides your child with peaceful bedtime stories like 'The Ghee Coconut' — inspiring purity, honesty, small brave steps and inner goodness.
            - generic [ref=e292]: "✨ Teaches: Purity, Courage & Inner Goodness"
            - generic [ref=e293]:
              - link "Details" [ref=e294] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-014
              - link "Order →" [ref=e295] [cursor=pointer]:
                - /url: /products/detail.html?slug=ds-014
    - generic [ref=e297]:
      - generic [ref=e298]:
        - generic [ref=e299]: 🎁 Bundle & Save
        - heading "Divine Stories Combo Offers" [level=2] [ref=e300]
        - paragraph [ref=e301]:
          - text: Mix & match any of our
          - strong [ref=e302]: 14 bedtime story books
          - text: (including Ayyappa) — shipping shown clearly by region.
      - tablist "Combo offer edition" [ref=e303]:
        - tab "Standard Combo (₹75 / book)" [selected] [ref=e304] [cursor=pointer]
        - tab "Customized Combo (₹90 / book)" [ref=e305] [cursor=pointer]
      - table [ref=e307]:
        - rowgroup [ref=e308]:
          - row [ref=e309]:
            - columnheader "Pack Size" [ref=e310]
            - columnheader "Combo Price" [ref=e311]
            - columnheader "Savings" [ref=e312]
            - columnheader "Chennai (+₹60)" [ref=e313]
            - columnheader "Rest of TN (+₹99)" [ref=e314]
            - columnheader "Other States (+₹120)" [ref=e315]
        - rowgroup [ref=e316]:
          - row [ref=e317]:
            - cell [ref=e318]:
              - strong [ref=e319]: 3 Books
            - cell [ref=e320]:
              - strong [ref=e321]: ₹215
            - cell "Save ₹10" [ref=e322]
            - cell "₹275" [ref=e324]
            - cell "₹314" [ref=e325]
            - cell "₹335" [ref=e326]
          - row [ref=e327]:
            - cell [ref=e328]:
              - strong [ref=e329]: 5 Books
            - cell [ref=e330]:
              - strong [ref=e331]: ₹349
            - cell "Save ₹26" [ref=e332]
            - cell "₹409" [ref=e334]
            - cell "₹448" [ref=e335]
            - cell "₹469" [ref=e336]
          - row [ref=e337]:
            - cell [ref=e338]:
              - strong [ref=e339]: 8 Books
            - cell [ref=e340]:
              - strong [ref=e341]: ₹549
            - cell "Save ₹51" [ref=e342]
            - cell "₹609" [ref=e344]
            - cell "₹648" [ref=e345]
            - cell "₹669" [ref=e346]
          - row [ref=e347]:
            - cell [ref=e348]:
              - strong [ref=e349]: 10 Books
            - cell [ref=e350]:
              - strong [ref=e351]: ₹679
            - cell "Save ₹71" [ref=e352]
            - cell "₹739" [ref=e354]
            - cell "₹778" [ref=e355]
            - cell "₹799" [ref=e356]
          - row [ref=e357]:
            - cell [ref=e358]:
              - strong [ref=e359]: 13 Books
            - cell [ref=e360]:
              - strong [ref=e361]: ₹890
            - cell "Save ₹85" [ref=e362]
            - cell "₹950" [ref=e364]
            - cell "₹989" [ref=e365]
            - cell "₹1,010" [ref=e366]
      - paragraph [ref=e367]:
        - text: 💡 Add any 3, 5, 8, 10, or 13 stories to your cart (no online payment now) — our team confirms your combo discount & delivery charges before dispatch!
        - link "Need a custom/bulk quote? →" [ref=e368] [cursor=pointer]:
          - /url: /enquiry
    - generic [ref=e370]:
      - generic [ref=e371]:
        - generic [ref=e372]: 🪔 New Devotional Collection
        - heading "2027 Murugan Devotional Specials" [level=2] [ref=e373]
        - paragraph [ref=e374]: QR audio-enabled devotional wall calendar & 48-day bilingual Likhita Japa practice journal.
      - generic [ref=e375]:
        - article [ref=e376]:
          - link "Divine Lord Murugan 2027 Wall Calendar 2027 Calendar" [ref=e377] [cursor=pointer]:
            - /url: /products/detail.html?slug=murugan-calendar-2027
            - img "Divine Lord Murugan 2027 Wall Calendar" [ref=e378]
            - generic [ref=e379]: 2027 Calendar
          - generic [ref=e380]:
            - heading "Divine Lord Murugan 2027 Wall Calendar" [level=3] [ref=e381]
            - paragraph [ref=e382]: 13-page full glossy wall calendar with 2027 festival dates & scannable 'Om Saravana Bhava' QR audio chant.
            - generic [ref=e383]:
              - strong [ref=e384]: ₹189
              - generic [ref=e385]: Bulk MOQ 15
            - link "View Details & Order →" [ref=e387] [cursor=pointer]:
              - /url: /products/detail.html?slug=murugan-calendar-2027
        - article [ref=e388]:
          - link "48 Days Om Saravana Bhava Chanting & Writing Practice Book 48-Day Journal" [ref=e389] [cursor=pointer]:
            - /url: /products/detail.html?slug=om-saravana-bhava-48-days
            - img "48 Days Om Saravana Bhava Chanting & Writing Practice Book" [ref=e390]
            - generic [ref=e391]: 48-Day Journal
          - generic [ref=e392]:
            - heading "48 Days Om Saravana Bhava Practice Book" [level=3] [ref=e393]
            - paragraph [ref=e394]: 56-page bilingual Tamil & English Likhita Japa journal with 48-day tracker, 2027 vratam dates & 108x QR chant.
            - generic [ref=e395]:
              - strong [ref=e396]: ₹199
              - generic [ref=e397]: Bulk MOQ 15
            - link "View Details & Order →" [ref=e399] [cursor=pointer]:
              - /url: /products/detail.html?slug=om-saravana-bhava-48-days
    - generic [ref=e401]:
      - generic [ref=e402]:
        - generic [ref=e403]: 🪔 Devotional Combos
        - heading "2027 Murugan Devotional Combos" [level=2] [ref=e404]
        - paragraph [ref=e405]: Curated family keepsake sets for Amma, Appa & Kids. Delivery charges are separate and vary by location.
      - generic [ref=e406]:
        - generic [ref=e407]:
          - img "2027 Murugan Devotional Combos"
        - generic [ref=e408]:
          - article [ref=e409]:
            - generic [ref=e410]:
              - generic [ref=e411]: Parents' Set · 2-in-1
              - 'heading "Combo 1: Parents'' Set (2-in-1)" [level=3] [ref=e412]'
              - list [ref=e413]:
                - listitem [ref=e414]:
                  - generic [ref=e415]: ✔
                  - generic [ref=e416]: 48 Days Om Saravana Bhava QR Writing Book
                - listitem [ref=e417]:
                  - generic [ref=e418]: ✔
                  - generic [ref=e419]: 2027 Murugan Devotional Wall Calendar
              - generic [ref=e420]:
                - strong [ref=e421]: ₹458
                - generic [ref=e422]: MRP ₹565
              - link "View & Order →" [ref=e424] [cursor=pointer]:
                - /url: /products/detail.html?slug=murugan-combo-parents
          - article [ref=e425]:
            - generic [ref=e426]:
              - generic [ref=e427]: Best Value · 3-in-1
              - 'heading "Combo 2: Complete Family Set (3-in-1)" [level=3] [ref=e428]'
              - list [ref=e429]:
                - listitem [ref=e430]:
                  - generic [ref=e431]: ✔
                  - generic [ref=e432]: 48 Days Om Saravana Bhava QR Writing Book
                - listitem [ref=e433]:
                  - generic [ref=e434]: ✔
                  - generic [ref=e435]: 2027 Murugan Devotional Wall Calendar
                - listitem [ref=e436]:
                  - generic [ref=e437]: ✔
                  - generic [ref=e438]: Murugan's Gentle Blessing Bedtime Storybook
              - generic [ref=e439]:
                - strong [ref=e440]: ₹525
                - generic [ref=e441]: MRP ₹650
              - link "View & Order →" [ref=e443] [cursor=pointer]:
                - /url: /products/detail.html?slug=murugan-combo-family
    - generic [ref=e445]:
      - heading "Frequently Asked Questions" [level=2] [ref=e447]
      - generic [ref=e448]:
        - group [ref=e449]:
          - generic "Can I add my child's name to any Divine Story book? +" [ref=e450] [cursor=pointer]
        - group [ref=e451]:
          - generic "What age group are Divine Stories best suited for? +" [ref=e452] [cursor=pointer]
        - group [ref=e453]:
          - generic "Can I order multiple stories together for return gifts? +" [ref=e454] [cursor=pointer]
  - contentinfo [ref=e455]:
    - generic [ref=e458]:
      - generic [ref=e459]:
        - generic [aria-hidden] [ref=e460]: 🎨
        - generic [ref=e461]:
          - strong [ref=e462]: Handcrafted in Chennai
          - generic [ref=e463]: Made with love & care
      - generic [ref=e464]:
        - generic [aria-hidden] [ref=e465]: 🚚
        - generic [ref=e466]:
          - strong [ref=e467]: Pan-India Delivery
          - generic [ref=e468]: Tracked doorstep shipping
      - generic [ref=e469]:
        - generic [aria-hidden] [ref=e470]: ✨
        - generic [ref=e471]:
          - strong [ref=e472]: Personalised Editions
          - generic [ref=e473]: Name & photo covers
      - generic [ref=e474]:
        - generic [aria-hidden] [ref=e475]: 🐝
        - generic [ref=e476]:
          - strong [ref=e477]: Earn Bee Points
          - generic [ref=e478]: Save on every order
    - generic [ref=e479]:
      - generic [ref=e480]:
        - link "HoneyBee Learning HoneyBee Learning Personalised Kids Books" [ref=e481] [cursor=pointer]:
          - /url: /
          - img "HoneyBee Learning" [ref=e482]
          - generic [ref=e483]:
            - strong [ref=e484]:
              - emphasis [ref=e485]: HoneyBee
              - text: Learning
            - generic [ref=e486]: Personalised Kids Books
        - paragraph [ref=e487]: Personalised activity books, reusable wipe-and-learn workbooks, divine moral stories, ocean kits, reusable charts, and birthday return gifts handcrafted in Chennai.
        - paragraph [ref=e488]: 📍 Medavakkam, Chennai, Tamil Nadu 600100
        - link "Need help choosing? Send an enquiry →" [ref=e490] [cursor=pointer]:
          - /url: /enquiry.html
      - generic [ref=e491]:
        - heading "Collections" [level=4] [ref=e492]
        - link "Theme Based Books" [ref=e493] [cursor=pointer]:
          - /url: /theme-books.html
        - link "Divine Story Books" [ref=e494] [cursor=pointer]:
          - /url: ""
        - link "Ocean Learning Kits" [ref=e495] [cursor=pointer]:
          - /url: /ocean-kits.html
        - link "Reusable Charts" [ref=e496] [cursor=pointer]:
          - /url: /charts.html
        - link "Birthday Return Gifts" [ref=e497] [cursor=pointer]:
          - /url: /return-gifts.html
        - link "All Products" [ref=e498] [cursor=pointer]:
          - /url: /products.html
      - generic [ref=e499]:
        - heading "Account & Help" [level=4] [ref=e500]
        - link "Sign In / Account" [ref=e501] [cursor=pointer]:
          - /url: /login.html?next=divine-stories.html
        - link "My Profile & Bee Points" [ref=e502] [cursor=pointer]:
          - /url: /profile.html
        - link "My Orders" [ref=e503] [cursor=pointer]:
          - /url: /my-orders.html
        - link "Customer Reviews" [ref=e504] [cursor=pointer]:
          - /url: /reviews.html
        - link "Write a Review" [ref=e505] [cursor=pointer]:
          - /url: /write-review.html
        - link "Our Story" [ref=e506] [cursor=pointer]:
          - /url: /about.html
        - link "FAQ" [ref=e507] [cursor=pointer]:
          - /url: /faq.html
      - generic [ref=e508]:
        - heading "Contact & Hours" [level=4] [ref=e509]
        - link "support@honeybeelearning.co.in" [ref=e510] [cursor=pointer]:
          - /url: mailto:support@honeybeelearning.co.in
        - link "+91 88836 24873" [ref=e516] [cursor=pointer]:
          - /url: tel:+918883624873
        - link "@honeybee.learning.co ↗" [ref=e521] [cursor=pointer]:
          - /url: https://www.instagram.com/honeybee.learning.co
        - generic [ref=e527]: Mon–Sat · 9:00 AM – 8:00 PM IST
        - generic "Accepted payment methods after confirmation" [ref=e528]:
          - generic [ref=e529]: UPI
          - generic [ref=e530]: GPay
          - generic [ref=e531]: PhonePe
          - generic [ref=e532]: Bank Transfer
    - generic [ref=e534]:
      - generic [ref=e535]:
        - generic [ref=e536]: © 2027 HoneyBee Learning · Handcrafted with care for curious little minds.
        - link [ref=e537] [cursor=pointer]:
          - /url: https://vectariseanalytics.in/
          - generic [aria-hidden] [ref=e538]: ⚡
          - generic [ref=e539]:
            - text: Built & maintained by
            - strong [ref=e540]: Vectarise Analytics
          - generic [aria-hidden] [ref=e541]: ↗
      - generic [ref=e542]:
        - link "FAQ" [ref=e543] [cursor=pointer]:
          - /url: /faq.html
        - link "Our Story" [ref=e544] [cursor=pointer]:
          - /url: /about.html
        - link "Enquiries" [ref=e545] [cursor=pointer]:
          - /url: /enquiry.html
  - dialog "Shopping Cart" [ref=e546]:
    - generic [ref=e547]:
      - generic [ref=e548]:
        - heading "Your Cart" [level=3] [ref=e549]
        - text: 0 items
      - button "Close cart" [ref=e550] [cursor=pointer]: ✕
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
      |         ^ Error: FALLBACK FINDING on /divine-stories.html: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.
  193 |     });
  194 |   }
  195 | });
  196 | 
```