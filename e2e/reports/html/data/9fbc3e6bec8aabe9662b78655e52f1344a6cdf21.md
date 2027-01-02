# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: database/failure-fallback.spec.ts >> Database Failure & Fallback Behavior >> ocean kits surfaces DB error instead of silent static fallback on HTTP 500
- Location: e2e/database/failure-fallback.spec.ts:172:5

# Error details

```
Error: FALLBACK FINDING on /ocean-kits.html: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.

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
          - /url: /login.html?next=ocean-kits.html
          - generic [ref=e34]: Sign In
  - main [ref=e35]:
    - generic [ref=e37]:
      - generic [ref=e38]:
        - generic [ref=e39]: 🌊 Screen-Free Learning Combos
        - heading "Ocean Learning Kits" [level=1] [ref=e40]
        - paragraph [ref=e41]:
          - text: Carefully curated marine-themed activity combos packed with reusable laminated books, tracing, mazes, puzzles & coloring — with
          - strong [ref=e42]: free stationery & stickers
          - text: included.
        - generic [ref=e43]:
          - generic [ref=e44]: 📚 4 Age-Matched Kits
          - generic [ref=e45]: 🎯 Ages 3–12 Years
          - generic [ref=e46]: 🎁 Freebies Included
          - generic [ref=e47]: 📦 Starting ₹340
        - generic [ref=e48]:
          - link "Explore Kits ↓" [ref=e49] [cursor=pointer]:
            - /url: "#ok-kits"
          - link "Compare All 4" [ref=e50] [cursor=pointer]:
            - /url: "#ok-compare"
      - generic [ref=e52]:
        - img "HoneyBee Learning Ocean Learning Kits" [ref=e53]
        - generic: ♻️ Reusable Book
        - generic: 🎁 Free Stationery
    - generic [ref=e55]:
      - generic [ref=e56]:
        - generic [ref=e57]: 💰
        - generic [ref=e58]:
          - strong [ref=e59]: Worth up to ₹950+
          - generic [ref=e60]: Bundle savings up to 32%
      - generic [ref=e61]:
        - generic [ref=e62]: 🎁
        - generic [ref=e63]:
          - strong [ref=e64]: Free Goodies
          - generic [ref=e65]: Pencil, eraser, crayon & stickers
      - generic [ref=e66]:
        - generic [ref=e67]: ♻️
        - generic [ref=e68]:
          - strong [ref=e69]: Reusable Book
          - generic [ref=e70]: Laminated A5 lesson book in all kits
      - generic [ref=e71]:
        - generic [ref=e72]: 🚚
        - generic [ref=e73]:
          - strong [ref=e74]: Pan-India Delivery
          - generic [ref=e75]: Handcrafted in Chennai
    - generic [ref=e77]:
      - generic [ref=e78]:
        - generic [ref=e79]: 🐠 Choose Your Combo
        - heading "Pick the Right Kit by Age" [level=2] [ref=e80]
        - paragraph [ref=e81]: Every kit combines fun ocean visuals with real fine-motor, writing, and logic practice.
      - generic [ref=e82]:
        - article [ref=e83]:
          - generic [ref=e84]:
            - img "Ocean Starter Learning Kit" [ref=e85]
            - generic [ref=e86]: Great for Beginners
            - generic [ref=e87]: 32% OFF
          - generic [ref=e88]:
            - generic [ref=e89]: Ages 3–4 Years
            - heading "Ocean Starter Learning Kit" [level=3] [ref=e90]
            - generic [ref=e91]:
              - strong [ref=e92]: ₹340
              - generic [ref=e93]: Worth ₹500+
            - paragraph [ref=e94]: Introduce your toddler to the joy of learning! Colorful ocean pages that help explore shapes, colors, and simple activities while improving motor skills.
            - generic [ref=e95]:
              - generic [ref=e96]: 📦 What's Included
              - list [ref=e97]:
                - listitem [ref=e98]:
                  - generic [ref=e99]: ✔
                  - text: A5 Reusable Laminated Lesson Book
                - listitem [ref=e100]:
                  - generic [ref=e101]: ✔
                  - text: A4 Ocean Coloring Book
            - generic [ref=e102]:
              - generic [ref=e103]: Color Recognition
              - generic [ref=e104]: Observation
              - generic [ref=e105]: Fine Motor Skills
              - generic [ref=e106]: Creativity
            - generic [ref=e107]: 🎁 Motivational Stickers Included
            - generic [ref=e109]:
              - link "View Details" [ref=e110] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-starter
              - link "Order Kit →" [ref=e111] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-starter
        - article [ref=e112]:
          - generic [ref=e113]:
            - img "Ocean Skill Builder Kit" [ref=e114]
            - generic [ref=e115]: Popular
            - generic [ref=e116]: 32% OFF
          - generic [ref=e117]:
            - generic [ref=e118]: Ages 4–5 Years
            - heading "Ocean Skill Builder Kit" [level=3] [ref=e119]
            - generic [ref=e120]:
              - strong [ref=e121]: ₹440
              - generic [ref=e122]: Worth ₹650+
            - paragraph [ref=e123]: Build confidence and early writing skills through engaging tracing and coloring. Kids learn letters, shapes, and patterns in a fun ocean-themed world.
            - generic [ref=e124]:
              - generic [ref=e125]: 📦 What's Included
              - list [ref=e126]:
                - listitem [ref=e127]:
                  - generic [ref=e128]: ✔
                  - text: A5 Reusable Laminated Lesson Book
                - listitem [ref=e129]:
                  - generic [ref=e130]: ✔
                  - text: A4 Tracing Practice Book
                - listitem [ref=e131]:
                  - generic [ref=e132]: ✔
                  - text: A4 Ocean Coloring Book
            - generic [ref=e133]:
              - generic [ref=e134]: Handwriting Readiness
              - generic [ref=e135]: Creativity
              - generic [ref=e136]: Pattern Recognition
              - generic [ref=e137]: Fine Motor
            - generic [ref=e138]:
              - generic [ref=e139]: 🎁 Free Pencil + Eraser + Crayon
              - generic [ref=e140]: 🎁 Motivational Stickers
            - generic [ref=e141]:
              - link "View Details" [ref=e142] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-skill
              - link "Order Kit →" [ref=e143] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-skill
        - article [ref=e144]:
          - generic [ref=e145]:
            - img "Ocean Brain Booster Kit" [ref=e146]
            - generic [ref=e147]: Best Value
            - generic [ref=e148]: 29% OFF
          - generic [ref=e149]:
            - generic [ref=e150]: Ages 5–7 Years
            - heading "Ocean Brain Booster Kit" [level=3] [ref=e151]
            - generic [ref=e152]:
              - strong [ref=e153]: ₹600
              - generic [ref=e154]: Worth ₹850+
            - paragraph [ref=e155]: A perfect blend of learning and fun! Writing practice, maze puzzles, and coloring designed to improve focus and logical thinking in growing minds.
            - generic [ref=e156]:
              - generic [ref=e157]: 📦 What's Included
              - list [ref=e158]:
                - listitem [ref=e159]:
                  - generic [ref=e160]: ✔
                  - text: A5 Reusable Laminated Lesson Book
                - listitem [ref=e161]:
                  - generic [ref=e162]: ✔
                  - text: A4 Tracing / Writing Book
                - listitem [ref=e163]:
                  - generic [ref=e164]: ✔
                  - text: A4 Maze Puzzle Book
                - listitem [ref=e165]:
                  - generic [ref=e166]: ✔
                  - text: A4 Ocean Coloring Book
            - generic [ref=e167]:
              - generic [ref=e168]: Logical Thinking
              - generic [ref=e169]: Problem Solving
              - generic [ref=e170]: Writing Practice
              - generic [ref=e171]: Focus
            - generic [ref=e172]:
              - generic [ref=e173]: 🎁 Free Pencil + Eraser + Crayon
              - generic [ref=e174]: 🎁 Motivational Stickers
            - generic [ref=e175]:
              - link "View Details" [ref=e176] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-brain
              - link "Order Kit →" [ref=e177] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-brain
        - article [ref=e178]:
          - generic [ref=e179]:
            - img "Ocean Genius Puzzle Kit" [ref=e180]
            - generic [ref=e181]: Most Popular
            - generic [ref=e182]: 32% OFF
          - generic [ref=e183]:
            - generic [ref=e184]: Ages 8–12 Years
            - heading "Ocean Genius Puzzle Kit" [level=3] [ref=e185]
            - generic [ref=e186]:
              - strong [ref=e187]: ₹650
              - generic [ref=e188]: Worth ₹950+
            - paragraph [ref=e189]: For kids who love challenges! Advanced maze puzzles, word search and crossword games that strengthen vocabulary and problem-solving skills.
            - generic [ref=e190]:
              - generic [ref=e191]: 📦 What's Included
              - list [ref=e192]:
                - listitem [ref=e193]:
                  - generic [ref=e194]: ✔
                  - text: A5 Reusable Laminated Lesson Book
                - listitem [ref=e195]:
                  - generic [ref=e196]: ✔
                  - text: A4 Maze Challenge Book
                - listitem [ref=e197]:
                  - generic [ref=e198]: ✔
                  - text: A4 Word Search Book
                - listitem [ref=e199]:
                  - generic [ref=e200]: ✔
                  - text: A4 Crossword Puzzle Book
            - generic [ref=e201]:
              - generic [ref=e202]: Vocabulary
              - generic [ref=e203]: Memory
              - generic [ref=e204]: Logical Reasoning
              - generic [ref=e205]: Puzzle Solving
            - generic [ref=e206]:
              - generic [ref=e207]: 🎁 Free Pencil + Eraser + Crayon
              - generic [ref=e208]: 🎁 Motivational Stickers
            - generic [ref=e209]:
              - link "View Details" [ref=e210] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-genius
              - link "Order Kit →" [ref=e211] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-genius
    - generic [ref=e213]:
      - generic [ref=e214]:
        - heading "Quick Kit Comparison" [level=2] [ref=e215]
        - paragraph [ref=e216]: Compare included books, freebies, and prices side by side.
      - table [ref=e218]:
        - rowgroup [ref=e219]:
          - row [ref=e220]:
            - columnheader "Kit" [ref=e221]
            - columnheader "Age Group" [ref=e222]
            - columnheader "Books Included" [ref=e223]
            - columnheader "Freebies" [ref=e224]
            - columnheader "Price" [ref=e225]
            - columnheader [ref=e226]
        - rowgroup [ref=e227]:
          - row [ref=e228]:
            - cell [ref=e229]:
              - strong [ref=e230]: 🐠 Ocean Starter Learning Kit
            - cell "Ages 3–4 Years" [ref=e231]
            - cell "2 Book(s)" [ref=e232]
            - cell "Motivational Stickers Included" [ref=e233]
            - cell [ref=e234]:
              - strong [ref=e235]: ₹340
            - cell [ref=e236]:
              - link "View →" [ref=e237] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-starter
          - row [ref=e238]:
            - cell [ref=e239]:
              - strong [ref=e240]: 🌊 Ocean Skill Builder Kit
            - cell "Ages 4–5 Years" [ref=e241]
            - cell "3 Book(s)" [ref=e242]
            - cell "Free Pencil + Eraser + Crayon, Motivational Stickers" [ref=e243]
            - cell [ref=e244]:
              - strong [ref=e245]: ₹440
            - cell [ref=e246]:
              - link "View →" [ref=e247] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-skill
          - row [ref=e248]:
            - cell [ref=e249]:
              - strong [ref=e250]: 🧠 Ocean Brain Booster Kit
            - cell "Ages 5–7 Years" [ref=e251]
            - cell "4 Book(s)" [ref=e252]
            - cell "Free Pencil + Eraser + Crayon, Motivational Stickers" [ref=e253]
            - cell [ref=e254]:
              - strong [ref=e255]: ₹600
            - cell [ref=e256]:
              - link "View →" [ref=e257] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-brain
          - row [ref=e258]:
            - cell [ref=e259]:
              - strong [ref=e260]: 🚀 Ocean Genius Puzzle Kit
            - cell "Ages 8–12 Years" [ref=e261]
            - cell "4 Book(s)" [ref=e262]
            - cell "Free Pencil + Eraser + Crayon, Motivational Stickers" [ref=e263]
            - cell [ref=e264]:
              - strong [ref=e265]: ₹650
            - cell [ref=e266]:
              - link "View →" [ref=e267] [cursor=pointer]:
                - /url: /products/detail.html?slug=kit-genius
    - generic [ref=e269]:
      - heading "Frequently Asked Questions" [level=2] [ref=e271]
      - generic [ref=e272]:
        - group [ref=e273]:
          - generic "Is the A5 lesson book reusable? +" [ref=e274] [cursor=pointer]
        - group [ref=e275]:
          - generic "Do I have to pay online right now? +" [ref=e276] [cursor=pointer]
        - group [ref=e277]:
          - generic "Which kit should I pick if my child is between two age groups? +" [ref=e278] [cursor=pointer]
  - contentinfo [ref=e279]:
    - generic [ref=e282]:
      - generic [ref=e283]:
        - generic [aria-hidden] [ref=e284]: 🎨
        - generic [ref=e285]:
          - strong [ref=e286]: Handcrafted in Chennai
          - generic [ref=e287]: Made with love & care
      - generic [ref=e288]:
        - generic [aria-hidden] [ref=e289]: 🚚
        - generic [ref=e290]:
          - strong [ref=e291]: Pan-India Delivery
          - generic [ref=e292]: Tracked doorstep shipping
      - generic [ref=e293]:
        - generic [aria-hidden] [ref=e294]: ✨
        - generic [ref=e295]:
          - strong [ref=e296]: Personalised Editions
          - generic [ref=e297]: Name & photo covers
      - generic [ref=e298]:
        - generic [aria-hidden] [ref=e299]: 🐝
        - generic [ref=e300]:
          - strong [ref=e301]: Earn Bee Points
          - generic [ref=e302]: Save on every order
    - generic [ref=e303]:
      - generic [ref=e304]:
        - link "HoneyBee Learning HoneyBee Learning Personalised Kids Books" [ref=e305] [cursor=pointer]:
          - /url: /
          - img "HoneyBee Learning" [ref=e306]
          - generic [ref=e307]:
            - strong [ref=e308]:
              - emphasis [ref=e309]: HoneyBee
              - text: Learning
            - generic [ref=e310]: Personalised Kids Books
        - paragraph [ref=e311]: Personalised activity books, reusable wipe-and-learn workbooks, divine moral stories, ocean kits, reusable charts, and birthday return gifts handcrafted in Chennai.
        - paragraph [ref=e312]: 📍 Medavakkam, Chennai, Tamil Nadu 600100
        - link "Need help choosing? Send an enquiry →" [ref=e314] [cursor=pointer]:
          - /url: /enquiry.html
      - generic [ref=e315]:
        - heading "Collections" [level=4] [ref=e316]
        - link "Theme Based Books" [ref=e317] [cursor=pointer]:
          - /url: /theme-books.html
        - link "Divine Story Books" [ref=e318] [cursor=pointer]:
          - /url: /divine-stories.html
        - link "Ocean Learning Kits" [ref=e319] [cursor=pointer]:
          - /url: ""
        - link "Reusable Charts" [ref=e320] [cursor=pointer]:
          - /url: /charts.html
        - link "Birthday Return Gifts" [ref=e321] [cursor=pointer]:
          - /url: /return-gifts.html
        - link "All Products" [ref=e322] [cursor=pointer]:
          - /url: /products.html
      - generic [ref=e323]:
        - heading "Account & Help" [level=4] [ref=e324]
        - link "Sign In / Account" [ref=e325] [cursor=pointer]:
          - /url: /login.html?next=ocean-kits.html
        - link "My Profile & Bee Points" [ref=e326] [cursor=pointer]:
          - /url: /profile.html
        - link "My Orders" [ref=e327] [cursor=pointer]:
          - /url: /my-orders.html
        - link "Customer Reviews" [ref=e328] [cursor=pointer]:
          - /url: /reviews.html
        - link "Write a Review" [ref=e329] [cursor=pointer]:
          - /url: /write-review.html
        - link "Our Story" [ref=e330] [cursor=pointer]:
          - /url: /about.html
        - link "FAQ" [ref=e331] [cursor=pointer]:
          - /url: /faq.html
      - generic [ref=e332]:
        - heading "Contact & Hours" [level=4] [ref=e333]
        - link "support@honeybeelearning.co.in" [ref=e334] [cursor=pointer]:
          - /url: mailto:support@honeybeelearning.co.in
        - link "+91 88836 24873" [ref=e340] [cursor=pointer]:
          - /url: tel:+918883624873
        - link "@honeybee.learning.co ↗" [ref=e345] [cursor=pointer]:
          - /url: https://www.instagram.com/honeybee.learning.co
        - generic [ref=e351]: Mon–Sat · 9:00 AM – 8:00 PM IST
        - generic "Accepted payment methods after confirmation" [ref=e352]:
          - generic [ref=e353]: UPI
          - generic [ref=e354]: GPay
          - generic [ref=e355]: PhonePe
          - generic [ref=e356]: Bank Transfer
    - generic [ref=e358]:
      - generic [ref=e359]:
        - generic [ref=e360]: © 2027 HoneyBee Learning · Handcrafted with care for curious little minds.
        - link [ref=e361] [cursor=pointer]:
          - /url: https://vectariseanalytics.in/
          - generic [aria-hidden] [ref=e362]: ⚡
          - generic [ref=e363]:
            - text: Built & maintained by
            - strong [ref=e364]: Vectarise Analytics
          - generic [aria-hidden] [ref=e365]: ↗
      - generic [ref=e366]:
        - link "FAQ" [ref=e367] [cursor=pointer]:
          - /url: /faq.html
        - link "Our Story" [ref=e368] [cursor=pointer]:
          - /url: /about.html
        - link "Enquiries" [ref=e369] [cursor=pointer]:
          - /url: /enquiry.html
  - dialog "Shopping Cart" [ref=e370]:
    - generic [ref=e371]:
      - generic [ref=e372]:
        - heading "Your Cart" [level=3] [ref=e373]
        - text: 0 items
      - button "Close cart" [ref=e374] [cursor=pointer]: ✕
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
      |         ^ Error: FALLBACK FINDING on /ocean-kits.html: silently kept stale static/JSON content after HTTP 500 instead of showing an error + Retry state.
  193 |     });
  194 |   }
  195 | });
  196 | 
```