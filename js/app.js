/* ═══════════════════════════════════════════════
   HoneyBee Learning — Main Application JS
   ═══════════════════════════════════════════════

   Products are loaded from 3 split files:
     • data/products_activity.json  — Activity books
     • data/products_reusable.json  — Reusable wipe & learn
     • data/products_other.json     — Flashcards & charts
   Edit the relevant file to update that type.
   ═══════════════════════════════════════════════ */

// ─── GLOBAL STATE ───
let learningProducts = [];

let returnGifts = [];
let reviewsData = { text: [], photos: [], videos: [] };
let currentLearningType = 'activity';
let currentCombo = '';
let currentPrice = '';
let searchQuery = '';
let loadMoreObserver = null;
function isMobileProductFlow() { return window.innerWidth <= 768; }
function getProductsPerPage() { return isMobileProductFlow() ? 1 : (window.innerWidth >= 1280 ? 10 : (window.innerWidth >= 769 ? 8 : 6)); }
let currentProductPage = 1;
let currentAgeFilter = 'all';
let currentBookTypeFilter = 'all';
let currentMainStream = 'custom'; // 'custom', 'standard', 'gifts'

// ─── SCROLL REVEAL ───
const revealObs = new IntersectionObserver((entries) => {
    entries.forEach(e => {
        if (e.isIntersecting) {
            e.target.classList.add('visible');
            revealObs.unobserve(e.target);
        }
    });
}, { threshold: 0.1 });

function setupProductAutoLoad(hasMore) {
    if (loadMoreObserver) {
        loadMoreObserver.disconnect();
        loadMoreObserver = null;
    }
    if (!hasMore) return;

    const sentinel = document.getElementById('loadMoreSentinel');
    if (!sentinel) return;

    loadMoreObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                loadMoreObserver.unobserve(entry.target);
                loadMoreProducts();
            }
        });
    }, { rootMargin: '220px' });

    loadMoreObserver.observe(sentinel);
}

function setupMobileProductAutoLoad() {
    if (loadMoreObserver) {
        loadMoreObserver.disconnect();
        loadMoreObserver = null;
    }
    if (!isMobileProductFlow()) return;

    const sentinel = document.getElementById('loadMoreSentinel');
    if (!sentinel) return;

    loadMoreObserver = new IntersectionObserver((entries) => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                loadMoreObserver.unobserve(entry.target);
                loadMoreProducts();
            }
        });
    }, { rootMargin: '220px' });

    loadMoreObserver.observe(sentinel);
}

function matchesBookType(product) {
    if (currentBookTypeFilter === 'all') return true;
    return (product.productType || 'activity') === currentBookTypeFilter;
}

// Build WhatsApp link for divine products
function buildDivineWhatsAppLink(p) {
    const msg = encodeURIComponent(
        'Hi! I would like to order the Divine Story Book:\n' +
        '\uD83D\uDCDA ' + p.title + '\n' +
        '\uD83D\uDCB0 Price: \u20B9' + p.price + '\n\n' +
        'Please share more details and tell me how to personalise it with my child\u2019s name. \uD83D\uDE4F'
    );
    return 'https://wa.me/918883624873?text=' + msg;
}

function matchesAgeGroup(product) {
    if (currentAgeFilter === 'all') return true;
    const text = [product.shortDesc, product.fullDesc, ...(product.tags || []), ...(product.keywords || [])].join(' ').toLowerCase();
    switch (currentAgeFilter) {
        case '1-2':
            return /1[\-–]2|2[\-–]5|toddler|toddlers|baby/.test(text);
        case '3-5':
            return /3[\-–]5|preschool|lkg|nursery|toddler|toddlers/.test(text);
        case '6-8':
            return /6[\-–]8|class [1-3]|grade [1-3]|primary/.test(text);
        case '9-12':
            return /9[\-–]12|class [4-7]|grade [4-7]|upper primary|upper-primary/.test(text);
        default:
            return true;
    }
}

function handleFilterChange() {
    const ageSelect = document.getElementById('filterAge');
    const typeSelect = document.getElementById('filterType');
    currentAgeFilter = ageSelect ? ageSelect.value : 'all';
    currentBookTypeFilter = typeSelect ? typeSelect.value : 'all';
    currentProductPage = 1;
    renderLearningProducts(currentLearningType);
}

// ─── INIT ───
document.addEventListener('DOMContentLoaded', async () => {
    await Promise.all([
        loadProducts(),
        loadReturnGifts(),
        loadReviews()
    ]);
    initFilters();
    initReveal();
    initNavScroll();

    initFAQ();
    initSwipes();

    // ─── Auto-switch tab from URL param (e.g. ?tab=learning) ───
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (tabParam) {
        const tabBtn = document.getElementById('tab-' + tabParam);
        if (tabBtn) {
            switchStream(tabParam, tabBtn);
            // Scroll to the section after a short delay to let layout settle
            setTimeout(() => {
                const el = document.getElementById('streams');
                if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
            }, 150);
        }
    }
});

// ─── INIT FAQ ───
function initFAQ() {
    document.querySelectorAll('.faq-question').forEach(btn => {
        btn.addEventListener('click', () => {
            const item = btn.parentElement;
            const answer = btn.nextElementSibling;
            const isActive = item.classList.contains('active');

            // Close all
            document.querySelectorAll('.faq-item').forEach(i => {
                i.classList.remove('active');
                i.querySelector('.faq-answer').style.maxHeight = null;
            });

            // Open clicked if it wasn't active
            if (!isActive) {
                item.classList.add('active');
                answer.style.maxHeight = answer.scrollHeight + "px";
            }
        });
    });
}

// ─── DATA LOADERS ───
async function loadProducts() {
    try {
        // Load all 4 split files in parallel and merge into one array
        const [activityRes, reusableRes, otherRes, storiesRes] = await Promise.all([
            fetch('data/products_activity.json'),
            fetch('data/products_reusable.json'),
            fetch('data/products_other.json'),
            fetch('data/products_stories.json')
        ]);
        const [activity, reusable, other, stories] = await Promise.all([
            activityRes.json(),
            reusableRes.json(),
            otherRes.json(),
            storiesRes.json()
        ]);

        // 1. Tag activity books: Custom, Age 2+ / 3+
        activity.forEach(p => {
            p.mainCategory = 'custom';
            p.ageGroup = (p.id === 11 || (p.title && p.title.toLowerCase().includes('ocean'))) ? '3+' : '2+';
            p.uspBadge = '✨ Custom Photo & Name';
            if (p.id === 11 || (p.title && p.title.toLowerCase().includes('ocean'))) {
                p.featuredOrder = 2;
                p.title = 'Personalised Ocean Explorer Activity Book & Kit (3+)';
                p.ageGroup = '3+';
                p.uspBadge = '🌊 Ocean Explorer Combo (3+)';
            } else {
                p.featuredOrder = 10;
            }
        });

        // 2. Tag reusable books: Custom, Age 2+ / 3+
        reusable.forEach(p => {
            p.mainCategory = 'custom';
            p.ageGroup = '2+';
            p.uspBadge = '♻️ Reusable Wipe & Learn';
            p.featuredOrder = 20;
        });

        // 3. Tag divine stories: Custom, Age 0+
        const divineTagged = stories.map((s, idx) => ({
            ...s,
            productType: 'divine',
            mainCategory: 'custom',
            ageGroup: '0+',
            uspBadge: '🕉️ Divine Moral Series (0+)',
            featuredOrder: 3 + idx * 0.1,
            badge: s.badge || 'Divine Series',
            badgeType: s.badgeType || 'new',
            tags: s.tags || [],
            keywords: s.keywords || [],
            fallbackEmoji: s.godEmoji || '🕉️'
        }));

        // 4. Tag other products with accurate Custom vs Standard categorization:
        other.forEach(p => {
            const pid = p.id;
            if (pid === 204) {
                // Flagship: My First Writing Journey Book (2+)
                p.mainCategory = 'custom';
                p.ageGroup = '2+';
                p.featuredOrder = 1; // Top featured in custom
                p.title = 'My First Writing Journey Book — 7 Themes (Photo & Family Name)';
                p.uspBadge = '⭐ 7 Themes · Custom Photo & Family Tracing';
                p.shortDesc = 'Customised with your child\'s photo, name & family name tracing page! 7 themes (Dino, Space, Unicorn, Cars...). 25 reusable A4 wipe-clean pages.';
            } else if (pid === 203) {
                p.mainCategory = 'custom';
                p.ageGroup = '2+';
                p.featuredOrder = 5;
                p.uspBadge = '✍️ Personalised Name Tracing (Eng/Tam/Hin)';
            } else if (pid === 207) {
                p.mainCategory = 'custom';
                p.ageGroup = '3+';
                p.featuredOrder = 6;
                p.uspBadge = '✍️ Personalised Tamil Tracing Book';
            } else if (pid === 206) {
                // My First Visual Learning Book (0+)
                p.mainCategory = 'standard';
                p.ageGroup = '0+';
                p.featuredOrder = 1; // Top featured in standard
                p.title = 'My First Visual Learning Book for Babies (0+ Months)';
                p.uspBadge = '🍼 High-Contrast Visual Learning (0+)';
                p.shortDesc = 'High-contrast black, white & red visual stimulation book for infants (0–12 months). Stimulates brain development and optic nerve focus.';
            } else if (pid === 208) {
                // Phonics Level 1 (3+)
                p.mainCategory = 'standard';
                p.ageGroup = '3+';
                p.featuredOrder = 2;
                p.title = 'Honeybee Jungle Phonics Book — Level 1 (Sounds & Blending)';
                p.uspBadge = '🔤 Phonics Foundation Level 1 (3+)';
                p.shortDesc = 'Level 1: Letter sounds (A-Z), sound blending, vocabulary & mouth movement guide. Builds strong early reading skills for ages 3+.';
            } else if (pid === 209) {
                // Phonics Level 2 (3+)
                p.mainCategory = 'standard';
                p.ageGroup = '3+';
                p.featuredOrder = 3;
                p.title = 'Honeybee Jungle Phonics Book — Level 2 (Sentences & Fluency)';
                p.uspBadge = '🔤 Phonics Reading Level 2 (3+)';
                p.shortDesc = 'Level 2: CV & CVC word families, sight words, and reading fluency with certificates for ages 4+.';
            } else if (pid === 210) {
                // Tamil Book Normal & Reusable (3+)
                p.mainCategory = 'standard';
                p.ageGroup = '3+';
                p.featuredOrder = 4;
                p.title = 'My First Tamil Writing Journey (Normal & Reusable Wipe-and-Wipe)';
                p.uspBadge = '🌺 Tamil Book — Normal & Reusable (3+)';
                p.shortDesc = 'Step-by-step Tamil writing: Pre-writing strokes, உயிர் எழுத்துகள் (12) and மெய் எழுத்துகள் (18) with reusable write & wipe tracing.';
            } else if (pid === 205) {
                // Tables Book (Tamil & Hindi) (3+)
                p.mainCategory = 'standard';
                p.ageGroup = '3+';
                p.featuredOrder = 5;
                p.title = 'Kids Math Practice & Tables Book (Tamil & Hindi Options)';
                p.uspBadge = '🔢 Tables Book — Tamil & Hindi (3+)';
                p.shortDesc = 'Addition, subtraction & multiplication tables practice workbook with wipe-clean cheat sheets in Tamil & Hindi language options.';
            } else if (pid === 201 || pid === 202) {
                // Charts (English, Tamil, Hindi, Maths) (3+)
                p.mainCategory = 'standard';
                p.ageGroup = '3+';
                p.featuredOrder = 6;
                p.title = pid === 201 ? 'Reusable Laminated Learning Chart — Hospital Theme' : 'Reusable Laminated Learning Chart — Space Theme';
                p.uspBadge = '📊 Reusable Laminated Chart (3+)';
                p.shortDesc = 'Durable write & wipe laminated wall/desk learning charts. Available in English, Tamil, Hindi & Maths.';
            } else {
                p.mainCategory = 'standard';
                p.ageGroup = '3+';
                p.featuredOrder = 9;
                p.uspBadge = '📚 Learning Essential';
            }
        });

        learningProducts = [...activity, ...reusable, ...other, ...divineTagged];
        divineStories = stories;
        renderLearningProducts();
    } catch (e) {
        console.error('Failed to load products:', e);
    }
}

async function loadReturnGifts() {
    try {
        const res = await fetch('data/return-gifts.json');
        returnGifts = await res.json();
        renderReturnGifts();
    } catch (e) { console.error('Failed to load return gifts:', e); }
}

async function loadReviews() {
    try {
        const res = await fetch('data/reviews.json');
        reviewsData = await res.json();
        renderTestimonials();
        renderHomePhotoReviews();
        renderHomeVideoReviews();
    } catch (e) { console.error('Failed to load reviews:', e); }
}

// ─── RENDER LEARNING PRODUCTS (with pagination) ───
function renderLearningProducts(typeFilter, resetPage) {
    const grid = document.getElementById('learningGrid');
    if (!grid) return;
    const type = typeFilter || currentLearningType;

    if (resetPage !== false) currentProductPage = 1;

    // When a search query is active, search across ALL product types.
    // Otherwise, filter to only the active tab's type.
    const filtered = learningProducts.filter(p => {
        const matchesSearch = !searchQuery ||
            p.title.toLowerCase().includes(searchQuery) ||
            (p.shortDesc && p.shortDesc.toLowerCase().includes(searchQuery)) ||
            (p.fullDesc && p.fullDesc.toLowerCase().includes(searchQuery)) ||
            (p.tags && p.tags.some(t => t.toLowerCase().includes(searchQuery))) ||
            (p.keywords && p.keywords.some(k => k.toLowerCase().includes(searchQuery)));

        const matchesTypeTab = type === 'all' || (p.productType || 'activity') === type;
        const matchesBookTypeFilter = matchesBookType(p);
        const matchesAgeFilter = matchesAgeGroup(p);

        if (searchQuery) {
            // Search mode: ignore type tab, still apply filters if set
            return matchesSearch && matchesBookTypeFilter && matchesAgeFilter;
        }

        return matchesTypeTab && matchesBookTypeFilter && matchesAgeFilter;
    });

    // Show a hint banner when search is returning cross-type results
    const searchBanner = searchQuery
        ? `<div style="grid-column:1/-1;background:var(--honey-pale,#fff8e1);border:1.5px solid var(--honey,#f4a227);border-radius:10px;padding:10px 16px;font-size:0.85rem;font-weight:600;color:var(--brown,#6b3a1f);margin-bottom:4px;">🔍 Showing results across <strong>all categories</strong> for "${searchQuery}"</div>`
        : '';

    if (!filtered.length) {
        if (searchQuery) {
            grid.innerHTML = renderSearchNotFound(searchQuery);
        } else {
            grid.innerHTML = '<div class="empty-state" style="margin:40px auto; text-align: center; grid-column: 1/-1;"><span class="empty-icon">📦</span><p>No products in this category yet. Check back soon!</p></div>';
        }
        return;
    }

    // Pagination slice
    const mobileAutoLoad = isMobileProductFlow();
    const totalToShow = currentProductPage * getProductsPerPage();
    const visible = filtered.slice(0, totalToShow);
    const hasMore = filtered.length > totalToShow;

    const cardsHTML = visible.map((p) => {
        const isDivine = p.productType === 'divine';
        if (isDivine) {
            const _gc = {'Krishna':'#1a6b3c','Ganesha':'#e67e22','Hanuman':'#c0392b','Saraswathi':'#8e44ad','Durga':'#c0392b','Shiva':'#1a3a5c','Lakshmi':'#d4a017','Murugan':'#FF9933','Rama':'#1a6b3c','Karuppa':'#7f1d1d','Santa':'#b91c1c','Allah':'#14532d','Jesus':'#8b2635'}[p.godCharacter] || '#4A0E8F';
            const _wa = buildDivineWhatsAppLink(p);
            return '<div class="learning-card reveal" style="border:2px solid rgba(212,160,23,0.35);position:relative;overflow:hidden;">'
                + '<div style="position:absolute;top:0;left:0;right:0;height:3px;background:linear-gradient(90deg,#FF9933,#D4A017,#FF9933);"></div>'
                + '<div class="lcard-img-wrap">'
                + '<img src="' + p.image + '" alt="' + p.title + '" loading="lazy">'
                + '<div class="lcard-badges">'
                + '<span style="background:' + _gc + ';color:#fff;border-radius:50px;font-size:0.72rem;font-weight:800;padding:4px 10px;">' + (p.godEmoji||'') + ' ' + (p.godCharacter||'') + ' Series</span>'
                + '<div class="lcard-price" style="background:linear-gradient(135deg,#D4A017,#FF9933);">\u20B9' + p.price + '</div>'
                + '</div></div>'
                + '<div class="lcard-body">'
                + '<div class="lcard-title">' + p.title + '</div>'
                + '<div class="lcard-desc">' + p.shortDesc + '</div>'
                + '<div class="lcard-tags">' + (p.tags||[]).map(function(t){ return '<span class="lcard-tag">' + t + '</span>'; }).join('') + '<span class="lcard-tag" style="background:#F4EEFF;color:#6B2FAA;">' + (p.lessonEmoji||'') + ' ' + (p.lesson||'') + '</span></div>'
                + '<div class="lcard-footer" style="display:flex;gap:6px;"><a href="product.html?id=' + p.id + '" class="lcard-btn" style="background:linear-gradient(135deg,#FF9933,#D4A017);flex:1;text-align:center;">\uD83D\uDCD6 View Details</a><a href="' + _wa + '" target="_blank" rel="noopener" class="lcard-btn" style="background:#25D366;flex:0 0 auto;padding:10px 14px;">\uD83D\uDCAC</a></div>'
                + '</div></div>';
        }
        const badgeClass = p.badgeType === 'hot' ? 'badge-hot' : p.badgeType === 'new' ? 'badge-new' : 'badge-hot';
        return `
    <div class="learning-card reveal">
      <div class="lcard-img-wrap">
        <img src="${p.image}" alt="${p.title} — personalised activity book for kids, HoneyBee Learning" loading="lazy" onerror="this.parentElement.innerHTML='<span>${p.fallbackEmoji}</span>'">
        <div class="lcard-badges">
          <span class="${badgeClass}">${p.badge}</span>
          <div class="lcard-price">₹${p.price}</div>
        </div>
      </div>
      <div class="lcard-body">
        <div class="lcard-title">${p.title}</div>
        <div class="lcard-desc">${p.shortDesc}</div>
        <div class="lcard-tags">${p.tags.map(t => `<span class="lcard-tag">${t}</span>`).join('')}</div>
        <div class="lcard-footer">
          <a href="product.html?id=${p.id}" class="lcard-btn">View &amp; Order 📚</a>
        </div>
      </div>
    </div>`;
    }).join('');

    const loadMoreHTML = hasMore ? `
    <div class="load-more-wrap" style="grid-column: 1/-1; text-align: center; margin-top: 12px;">
        <div class="load-more-info">Scroll to load more products while browsing.</div>
        <button class="load-more-btn" onclick="loadMoreProducts()">
            Load More Products ↓
        </button>
        <div id="loadMoreSentinel" class="load-more-sentinel" aria-hidden="true"></div>
    </div>` : `
    <div class="load-more-wrap" style="grid-column: 1/-1; text-align: center; margin-top: 12px;">
        <div class="load-more-info all-loaded">✅ Showing all ${filtered.length} product${filtered.length !== 1 ? 's' : ''}</div>
    </div>`;

    grid.innerHTML = searchBanner + cardsHTML + loadMoreHTML;
    document.querySelectorAll('.reveal:not(.visible)').forEach(el => revealObs.observe(el));
    setupProductAutoLoad(hasMore);
}

// ─── LOAD MORE ───
function loadMoreProducts() {
    currentProductPage++;
    renderLearningProducts(currentLearningType, false);
}

// ─── SEARCH NOT FOUND — WhatsApp Enquiry Form ───
function renderSearchNotFound(query) {
    return `
    <div class="search-notfound-wrap" style="grid-column: 1/-1;">
        <div class="snf-card">
            <div class="snf-icon">🔍</div>
            <h3 class="snf-title">We couldn't find "${query}"</h3>
            <p class="snf-sub">But don't worry! We can create <strong>custom personalised books & products</strong> for any theme. Tell us what you're looking for and we'll get back to you on WhatsApp! 💬</p>

            <div class="snf-form" id="snfForm">
                <div class="snf-form-row">
                    <div class="snf-form-group">
                        <label class="snf-label">What theme are you looking for? *</label>
                        <input type="text" id="snfTheme" class="snf-input" placeholder="e.g. Minions, Superhero, Tamil festival..." value="${query}">
                    </div>
                    <div class="snf-form-group">
                        <label class="snf-label">Product type you need?</label>
                        <select id="snfType" class="snf-input">
                            <option value="">Select type (optional)</option>
                            <option value="Activity Book">📚 Activity Book</option>
                            <option value="Reusable Book">♻️ Reusable Wipe &amp; Learn Book</option>
                            <option value="Flashcards">🃏 Flashcards</option>
                            <option value="Return Gift Set">🎁 Birthday Return Gift Set</option>
                            <option value="Custom">🎨 Custom / Not sure</option>
                        </select>
                    </div>
                </div>
                <div class="snf-form-row">
                    <div class="snf-form-group">
                        <label class="snf-label">Child's age group?</label>
                        <select id="snfAge" class="snf-input">
                            <option value="">Select age (optional)</option>
                            <option value="1-2 years">1–2 years (Toddler)</option>
                            <option value="3-5 years">3–5 years (Preschool/LKG)</option>
                            <option value="6-8 years">6–8 years (Class 1–3)</option>
                            <option value="9-12 years">9–12 years (Class 4–7)</option>
                        </select>
                    </div>
                    <div class="snf-form-group">
                        <label class="snf-label">Your WhatsApp number *</label>
                        <input type="tel" id="snfPhone" class="snf-input" placeholder="10-digit number">
                    </div>
                </div>
                <div class="snf-form-group">
                    <label class="snf-label">Anything else you'd like? (optional)</label>
                    <textarea id="snfNotes" class="snf-input snf-textarea" placeholder="e.g. personalised with child's name, quantity needed, budget range..."></textarea>
                </div>
                <p id="snfError" style="color:#c0392b;font-size:0.85rem;font-weight:700;display:none;margin-bottom:8px;"></p>
                <button class="snf-submit-btn" onclick="submitSnfForm()">
                    <span>Send Enquiry via WhatsApp 💬</span>
                </button>
                <p class="snf-note">We'll reply within a few hours to help you find exactly what you need!</p>
            </div>

            <div class="snf-or-divider"><span>or</span></div>
            <button class="snf-clear-btn" onclick="clearSearch()">← Clear Search &amp; Browse All Products</button>
        </div>
    </div>`;
}

// ─── SUBMIT SEARCH NOT FOUND FORM ───
function submitSnfForm() {
    const theme = (document.getElementById('snfTheme').value || '').trim();
    const phone = (document.getElementById('snfPhone').value || '').trim();
    const type = document.getElementById('snfType').value;
    const age = document.getElementById('snfAge').value;
    const notes = (document.getElementById('snfNotes').value || '').trim();
    const errEl = document.getElementById('snfError');

    if (!theme) { errEl.textContent = '⚠️ Please enter the theme you are looking for.'; errEl.style.display = 'block'; return; }
    if (!phone || !/^\d{10}$/.test(phone.replace(/\s/g, ''))) { errEl.textContent = '⚠️ Please enter a valid 10-digit WhatsApp number.'; errEl.style.display = 'block'; return; }
    errEl.style.display = 'none';

    const payload = {
        _subject: "Custom Product Enquiry - HoneyBee Learning",
        Theme: theme,
        Phone: phone,
        Type: type,
        AgeGroup: age,
        Notes: notes
    };
    
    const btn = document.querySelector('.snf-submit-btn');
    const origText = btn.innerHTML;
    btn.innerHTML = 'Sending... ⏳';
    
    fetch('https://formsubmit.co/ajax/honeybeelearning.co@gmail.com', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
    }).then(r => r.json()).then(res => {
        alert("Enquiry Sent! We will reach out to you and customize based on your preference.");
        document.getElementById('snfTheme').value = '';
        clearSearch();
    }).catch(e => {
        errEl.textContent = '⚠️ Network error. Please try again.';
        errEl.style.display = 'block';
    }).finally(() => {
        btn.innerHTML = origText;
    });
}

// ─── LEARNING SUB-TAB SWITCHER ───
function switchLearning(type, btn) {
    currentLearningType = type;
    currentProductPage = 1;
    document.querySelectorAll('.learning-subtab').forEach(t => t.classList.remove('active'));
    btn.classList.add('active');
    renderLearningProducts(type);
}

// ─── SEARCH HANDLER ───
function handleSearch(val) {
    searchQuery = val.toLowerCase().trim();
    renderLearningProducts();
    renderReturnGifts();
}

function clearSearch() {
    searchQuery = '';
    const searchInput = document.getElementById('productSearch');
    if (searchInput) searchInput.value = '';
    renderLearningProducts();
    renderReturnGifts();
}

// ─── RENDER RETURN GIFTS ───
function renderReturnGifts() {
    const grid = document.getElementById('giftsGrid');
    if (!grid) return;

    const activeFilterBtn = document.querySelector('.filter-btn.active');
    const f = activeFilterBtn ? activeFilterBtn.dataset.filter : 'all';

    const filtered = returnGifts.filter(g => {
        const matchesCategory = f === 'all' || g.category === f;
        const matchesSearch = !searchQuery ||
            g.name.toLowerCase().includes(searchQuery) ||
            g.items.some(item => item.toLowerCase().includes(searchQuery));
        return matchesCategory && matchesSearch;
    });

    if (!filtered.length) {
        if (searchQuery) {
            grid.innerHTML = `<div class="empty-state" style="margin:40px auto; grid-column: 1/-1; text-align: center;">
                <span class="empty-icon" style="font-size:3rem;display:block;margin-bottom:10px;">🔍</span>
                <p style="font-weight:700;color:var(--text-soft);">No gift combos found for "${searchQuery}" in this filter.</p>
                <button onclick="clearSearch()" style="margin-top:15px;background:var(--green-pale);color:var(--green);border:none;padding:8px 20px;border-radius:50px;font-weight:800;cursor:pointer;">Clear Search</button>
            </div>`;
        } else {
            grid.innerHTML = '<div class="empty-state" style="margin:40px auto; text-align: center;"><span class="empty-icon">🎁</span><p>No items found in this category.</p></div>';
        }
        return;
    }

    grid.innerHTML = filtered.map(g => {
        const isPremium = g.isPremium;
        const headerStyle = isPremium ? ' style="background:linear-gradient(135deg,#fff8e1,#ffe082); border-bottom-color: rgba(255,160,0,0.3);"' : '';
        const nameStyle = isPremium ? ' style="color:#8b5a3a;"' : '';
        const badgeStyle = isPremium ? ' style="background:linear-gradient(135deg, #d35400, #e67e22);"' : '';
        const btnStyle = isPremium ? ' style="background:linear-gradient(135deg, #6b3a1f 0%, #4a2511 100%); box-shadow: 0 6px 20px rgba(107, 58, 31, 0.4);"' : '';
        const btnEmoji = isPremium ? '👑' : '🎁';
        return `
    <div class="product-card reveal" data-category="${g.category}">
      <div class="card-header"${headerStyle}>
        <span class="card-emoji">${g.emoji}</span>
        <div class="card-name"${nameStyle}>${g.name}</div>
        <div class="price-badge"${badgeStyle}><span class="price-mrp">${g.mrpLabel}</span><span class="price-actual">₹${g.price}</span></div>
      </div>
      <div class="card-body">
        <ul class="card-items">
          ${g.items.map(item => `<li><span class="check">✓</span>${item}</li>`).join('')}
        </ul>
        <button class="card-btn"${btnStyle} onclick="openOrderModal('${g.name}','₹${g.price}')">Customise & Order ${btnEmoji}</button>
      </div>
    </div>`;
    }).join('');
    document.querySelectorAll('.reveal:not(.visible)').forEach(el => revealObs.observe(el));
}

// ─── AVATAR HELPERS ───
function getInitials(name) {
    return name.split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
}
const AVATAR_COLORS = ['#3d6b24', '#f4a227', '#6b3a1f', '#5a9435', '#d35400', '#1a6b5a', '#8b5a3a', '#c0392b'];
function avatarColor(name) {
    let h = 0; for (const c of name) h = c.charCodeAt(0) + ((h << 5) - h);
    return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

// ─── RENDER TESTIMONIALS (text reviews) ───
function renderTestimonials() {
    const grid = document.getElementById('testiTrack');
    if (!grid || !reviewsData.text || !reviewsData.text.length) return;
    grid.innerHTML = reviewsData.text.map(r => `
    <div class="testi-card reveal">
      <div class="testi-quote">"</div>
      <div class="stars">${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</div>
      <div class="testi-text">${r.text}</div>
      <div class="testi-author">
        <div class="testi-avatar testi-avatar-initials" style="background:${avatarColor(r.name)}">${getInitials(r.name)}</div>
        <div>
          <div class="testi-name">${r.name}</div>
          <div class="testi-loc">${r.loc}${r.date ? ` &nbsp;&middot;&nbsp; <span class="review-date">${r.date}</span>` : ''}</div>
        </div>
      </div>
    </div>`).join('');
    document.querySelectorAll('.reveal:not(.visible)').forEach(el => revealObs.observe(el));
}

// ─── RENDER HOME PHOTO REVIEWS ───
function renderHomePhotoReviews() {
    const grid = document.getElementById('photoTrack');
    if (!grid || !reviewsData.photos || !reviewsData.photos.length) return;

    // render as flex column to match other cards
    grid.innerHTML = reviewsData.photos.map(r => `
    <div class="photo-review" onclick="openLightboxFromHome('${r.img}')" style="min-width: 280px; width: 280px; cursor: pointer; flex-shrink: 0; display: flex; flex-direction: column; overflow: hidden; border-radius: var(--radius); box-shadow: var(--shadow-card); background: white;">
        <img src="${r.img}" alt="Customer review photo — HoneyBee Learning personalised kids book" loading="lazy" style="width: 100%; height: 260px; object-fit: cover;">
        <div class="photo-caption" style="padding: 16px; display: flex; flex-direction: column; flex: 1;">
            ${r.stars ? `<div class="review-stars" style="color:var(--orange);font-size:1.1rem;margin-bottom:6px;">${renderStars(r.stars)}</div>` : ''}
            ${r.text ? `<p style="font-size:0.88rem;color:var(--text);margin-bottom:8px;line-height:1.5; flex: 1;">${r.text}</p>` : ''}
            ${r.name ? `<div class="pname" style="font-size:0.85rem;color:var(--text-soft);font-weight:700;text-align:right; margin-top: auto;">— ${r.name}${r.loc ? `, <span style="font-weight:600;">${r.loc}</span>` : ''}</div>` : ''}
        </div>
    </div>`).join('');
}

function renderStars(n) { return '★'.repeat(n) + '☆'.repeat(5 - n); }

function openLightboxFromHome(imgSrc) {
    let lb = document.getElementById('imageLightboxOverlay');
    if (!lb) {
        lb = document.createElement('div');
        lb.id = 'imageLightboxOverlay';
        lb.className = 'image-lightbox-overlay';
        lb.innerHTML = '<div class="ilb-backdrop" onclick="closeImageLightbox()"></div><button class="ilb-close" onclick="closeImageLightbox()" aria-label="Close image">✕</button><div class="ilb-wrap" onclick="closeImageLightbox()"><img id="ilbImg" src="" alt="Enlarged view" /></div>';
        document.body.appendChild(lb);
    }
    const imgEl = document.getElementById('ilbImg');
    if (imgEl) imgEl.src = imgSrc;
    lb.classList.add('open');
    document.body.classList.add('modal-open'); document.body.style.overflow = 'hidden';
}

function closeImageLightbox() {
    const lb = document.getElementById('imageLightboxOverlay');
    if (lb) lb.classList.remove('open');
    document.body.classList.remove('no-scroll');
    document.body.classList.remove('modal-open'); document.body.style.overflow = '';
    document.body.style.height = '';
}

// ─── RENDER HOME VIDEO REVIEWS (YouTube Shorts) ───
function renderHomeVideoReviews() {
    const grid = document.getElementById('videoTrack');
    if (!grid || !reviewsData.videos || !reviewsData.videos.length) return;

    grid.innerHTML = reviewsData.videos.map(r => {
        const ytId = r.youtube;
        const thumbUrl = `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`;
        const embedUrl = `https://www.youtube.com/embed/${ytId}?autoplay=1&rel=0&playsinline=1`;
        return `
        <div class="home-video-card">
            <div class="video-lazy-wrap" data-embed="${embedUrl}">
                <div class="video-play-overlay" onclick="loadYouTubeHome(this.parentElement)"
                     style="background-image:url('${thumbUrl}');">
                    <div class="video-thumb-gradient"></div>
                    <div class="video-play-circle">&#9654;</div>
                    <div class="video-play-meta">
                        <div class="video-play-name">${r.name}</div>
                        <div class="video-play-loc">${r.loc}</div>
                    </div>
                </div>
            </div>
            <div class="home-video-caption">
                <div class="stars">${'★'.repeat(r.stars)}${'☆'.repeat(5 - r.stars)}</div>
                <p class="testi-text" style="margin:8px 0 6px;">${r.text}</p>
                <div class="testi-name">${r.name} <span class="testi-loc" style="font-weight:600;">· ${r.loc}</span></div>
            </div>
        </div>`;
    }).join('');
}

function loadYouTubeHome(wrap) {
    const embedUrl = wrap.dataset.embed;
    if (!embedUrl) return;
    wrap.innerHTML = `<iframe
        src="${embedUrl}"
        frameborder="0"
        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowfullscreen
        style="width:100%;aspect-ratio:9/16;display:block;border-radius:var(--radius) var(--radius) 0 0;background:#000;">
    </iframe>`;
    delete wrap.dataset.embed;
}

// ─── REVIEW TAB SWITCHER (home page) ───
function switchHomeReview(type, btn) {
    document.querySelectorAll('#homeReviewTabs .review-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('#testimonials .review-content').forEach(c => c.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('home-review-' + type).classList.add('active');
}

// ─── STREAM & CATEGORY SWITCHING ───
function switchStreamCategory(category, btn) {
    currentMainStream = category;
    currentProductPage = 1;
    if (window.HBLTracker) {
        var catMap = { custom: 'Activity Books', standard: 'Other Learning', gifts: 'Return Gifts' };
        window.HBLTracker.track('product_category_viewed', {
            productCategory: catMap[category] || category,
            dedupeKey: 'cat_' + (catMap[category] || category)
        });
    }

    // Update stream tabs
    document.querySelectorAll('.stream-tab').forEach(t => t.classList.remove('active'));
    if (btn) {
        btn.classList.add('active');
    } else {
        const targetBtn = document.getElementById('tab-' + category);
        if (targetBtn) targetBtn.classList.add('active');
    }

    const streamLearning = document.getElementById('stream-learning');
    const streamGifts = document.getElementById('stream-gifts');
    const ageFilterRow = document.getElementById('streamAgeFilterRow');

    if (category === 'gifts') {
        if (streamLearning) streamLearning.classList.remove('active');
        if (streamGifts) streamGifts.classList.add('active');
        if (ageFilterRow) ageFilterRow.style.display = 'none';
        renderReturnGifts();
    } else {
        if (streamGifts) streamGifts.classList.remove('active');
        if (streamLearning) streamLearning.classList.add('active');
        if (ageFilterRow) ageFilterRow.style.display = 'flex';
        renderLearningProducts();
    }

    setTimeout(() => {
        document.querySelectorAll('.reveal:not(.visible)').forEach(el => revealObs.observe(el));
    }, 100);
}

// Backward-compatible switchStream
function switchStream(stream, btn) {
    if (stream === 'gifts') {
        switchStreamCategory('gifts', btn);
    } else {
        switchStreamCategory('custom', btn);
    }
}

// Filter by Age
function filterByAge(age, btn) {
    currentAgeFilter = age;
    currentProductPage = 1;
    document.querySelectorAll('.stream-age-pill').forEach(p => p.classList.remove('active'));
    if (btn) btn.classList.add('active');
    renderLearningProducts();
}

// Fast Finder Age Quick Jump
function quickAgeJump(age) {
    const streamsSec = document.getElementById('streams');
    if (streamsSec) {
        streamsSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    if (age === 'gifts') {
        switchStreamCategory('gifts');
    } else {
        currentAgeFilter = age;
        if (age === '0+') {
            switchStreamCategory('custom');
        } else if (age === '2+') {
            switchStreamCategory('custom');
        } else {
            switchStreamCategory('standard');
        }

        // Highlight matching age pill in filter bar
        document.querySelectorAll('.stream-age-pill').forEach(p => {
            if (p.getAttribute('data-age') === age) {
                p.classList.add('active');
            } else {
                p.classList.remove('active');
            }
        });
        renderLearningProducts();
    }
}

function scrollToStreams() {
    const streamsSec = document.getElementById('streams');
    if (streamsSec) {
        streamsSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}



// ─── FILTERS ───
function initFilters() {
    document.querySelectorAll('.filter-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            renderReturnGifts();
        });
    });
}

// ─── DETAIL MODAL ───
function openDetailModal(idx) {
    const p = learningProducts[idx];
    document.getElementById('dmImg').src = p.image;
    document.getElementById('dmImg').style.maxHeight = '220px';
    document.getElementById('dmImg').style.aspectRatio = '1 / 1';
    document.getElementById('dmTitle').textContent = p.title;
    document.getElementById('dmPrice').textContent = '₹' + p.price;
    document.getElementById('dmDesc').textContent = p.fullDesc;
    document.getElementById('dmTags').innerHTML = p.tags.map(t => `<span class="dmodal-tag">${t}</span>`).join('');
    document.getElementById('dmBtn').onclick = () => {
        closeDetailModal();
        openOrderModal(p.title, '₹' + p.price, false);
    };
    document.getElementById('dmodalOverlay').classList.add('open'); document.body.classList.add('modal-open'); document.body.classList.add('modal-open');
    document.body.classList.add('modal-open'); document.body.style.overflow = 'hidden';
}
function closeDetailModal() {
    const dmodal = document.getElementById('dmodalOverlay');
    if (dmodal) dmodal.classList.remove('open');
    document.body.classList.remove('no-scroll');
    document.body.classList.remove('modal-open'); document.body.style.overflow = '';
    document.body.style.height = '';
}
function closeDetailOnBg(e) { if (e.target === document.getElementById('dmodalOverlay')) closeDetailModal(); }

// ─── ORDER MODAL ───
function openOrderModal(name, price) {
    currentCombo = name; currentPrice = price;
    if (window.HBLTracker) {
        window.HBLTracker.track('personalisation_started', {
            productName: name,
            productCategory: 'Return Gifts',
            dedupeKey: 'ps_rg_' + name,
            metadata: { price: price }
        });
    }
    const mc = document.getElementById('modalCombo');
    if (mc) mc.textContent = name;
    const mcl = document.getElementById('modalComboLabel');
    if (mcl) mcl.textContent = name;
    const mp = document.getElementById('modalPrice');
    if (mp) mp.innerHTML = (price || '').replace('₹', '&#8377;');
    const oform = document.getElementById('orderForm');
    if (oform) oform.style.display = 'block';
    const ss = document.getElementById('successScreen');
    if (ss) { ss.classList.remove('show'); ss.style.display = 'none'; }
    const fe = document.getElementById('formError');
    if (fe) fe.style.display = 'none';
    const minDate = new Date(); minDate.setDate(minDate.getDate() + 3);
    const dd = document.getElementById('deliveryDate');
    if (dd) dd.min = minDate.toISOString().split('T')[0];
    const mo = document.getElementById('modalOverlay');
    if (mo) mo.classList.add('open');
    document.body.classList.add('modal-open'); document.body.style.overflow = 'hidden';
}
function closeOrderModal() {
    document.getElementById('modalOverlay').classList.remove('open');
    document.body.classList.remove('modal-open'); document.body.style.overflow = '';
    setTimeout(() => {
        document.getElementById('orderForm').style.display = 'block';
        document.getElementById('successScreen').classList.remove('show');
        ['buyerName', 'buyerPhone', 'childName', 'address', 'notes'].forEach(id => document.getElementById(id).value = '');
        document.getElementById('quantity').value = 10;
        document.getElementById('ageGroup').value = '';
        document.getElementById('deliveryDate').value = '';
    }, 300);
}
function closeModalOnBg(e) { if (e.target === document.getElementById('modalOverlay')) closeOrderModal(); }
function submitOrder() {
    const name = document.getElementById('buyerName').value.trim();
    const phone = document.getElementById('buyerPhone').value.trim();
    const child = document.getElementById('childName').value.trim();
    const qty = document.getElementById('quantity').value;
    const ddate = document.getElementById('deliveryDate').value;
    const addr = document.getElementById('address').value.trim();
    const age = document.getElementById('ageGroup').value;
    const notes = document.getElementById('notes').value.trim();
    const errEl = document.getElementById('formError');
    if (!name || !phone || !child || !qty || !ddate || !addr) { errEl.textContent = '⚠️ Please fill in all required fields marked with *'; errEl.style.display = 'block'; return; }
    if (!/^\d{10}$/.test(phone.replace(/\s/g, ''))) { errEl.textContent = '⚠️ Please enter a valid 10-digit phone number.'; errEl.style.display = 'block'; return; }
    errEl.style.display = 'none';
    const orderId = 'HBC' + Date.now().toString().slice(-6);
    const deliveryFmt = new Date(ddate).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });

    const waText = `Hi! I'd like to place an order for Return Gifts.
*Pack:* ${currentCombo}
*Quantity:* ${qty}
*Birthday Child:* ${child}
*Age Group:* ${age || 'N/A'}
*Party Date:* ${deliveryFmt}

*My Name:* ${name}
*Address:* ${addr}
${notes ? '\n*Notes:* ' + notes : ''}`;

    const waUrl = `https://wa.me/918883624873?text=${encodeURIComponent(waText)}`;
    const waBtn = document.getElementById('waProceedBtn');
    if (waBtn) {
        waBtn.href = waUrl;
        waBtn.setAttribute('data-track-product-name', currentCombo);
        waBtn.setAttribute('data-track-product-category', 'Return Gifts');
        waBtn.setAttribute('data-track-context', 'return_gift_modal_wa');
    }

    if (window.HBLTracker) {
        window.HBLTracker.track('personalisation_completed', {
            productName: currentCombo,
            productCategory: 'Return Gifts',
            dedupeKey: 'pc_rg_' + currentCombo,
            metadata: { quantity: qty, price: currentPrice }
        });
    }

    const payload = {
        _subject: "New Enquiry - HoneyBee Learning",
        Combo: currentCombo,
        Price: currentPrice,
        Quantity: qty,
        BuyerName: name,
        Phone: phone,
        ChildName: child,
        AgeGroup: age,
        DeliveryDate: deliveryFmt,
        Address: addr,
        Notes: notes
    };
    
    const btn = document.querySelector('.btn-submit');
    const origText = btn.innerHTML;
    btn.innerHTML = 'Sending... ⏳';
    
    const cfg = window.HBL_CONFIG || {};
    const attr = (window.HBLTracker && window.HBLTracker.getAttribution) ? window.HBLTracker.getAttribution() : {};
    const sbEnquiry = (cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY)
        ? fetch(`${cfg.SUPABASE_URL}/rest/v1/rpc/submit_public_enquiry`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'apikey': cfg.SUPABASE_ANON_KEY,
                'Authorization': `Bearer ${cfg.SUPABASE_ANON_KEY}`
            },
            body: JSON.stringify({
                p_name: name,
                p_mobile: phone,
                p_source: 'website_form',
                p_product_interest: currentCombo,
                p_age_band: ['2-5', '5-8', '8-12', 'mixed'].includes(age) ? age : null,
                p_quantity: parseInt(qty, 10) || null,
                p_preferred_date: ddate || null,
                p_notes: [child ? `Child: ${child}` : '', addr ? `Addr: ${addr}` : '', notes].filter(Boolean).join(' | '),
                p_attribution: {
                    traffic_source: attr.traffic_source || '',
                    utm_source: attr.utm_source || '',
                    utm_medium: attr.utm_medium || '',
                    utm_campaign: attr.utm_campaign || '',
                    landing_page: attr.landing_page || ''
                }
            })
        }).catch(() => null)
        : Promise.resolve(null);

    Promise.allSettled([
        sbEnquiry,
        fetch('https://formsubmit.co/ajax/honeybeelearning.co@gmail.com', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify(payload)
        }).then(r => r.json())
    ]).then(results => {
        const mailRes = results[1];
        if (mailRes.status === 'fulfilled') {
            document.getElementById('orderIdBox').textContent = `ENQUIRY #${orderId}`;
            const waLinkEl = document.getElementById('whatsappLink');
            if (waLinkEl) waLinkEl.style.display = 'none';
            document.getElementById('orderForm').style.display = 'none';
            document.getElementById('successScreen').classList.add('show');
        } else {
            errEl.textContent = '⚠️ Network error. Please try again.';
            errEl.style.display = 'block';
        }
    }).finally(() => {
        btn.innerHTML = origText;
    });
}

function initReveal() {
    document.querySelectorAll('.reveal').forEach(el => revealObs.observe(el));
}

// ─── NAV ACTIVE SCROLL ───
function initNavScroll() {
    window.addEventListener('scroll', () => {
        let current = '';
        document.querySelectorAll('section[id]').forEach(s => {
            if (window.scrollY >= s.offsetTop - 120) current = s.id;
        });
        document.querySelectorAll('.nav-links a').forEach(a => a.classList.toggle('active', a.getAttribute('href') === '#' + current));
    });
}

// ─── CAROUSEL SCROLL ───
function scrollCarousel(trackId, dir) {
    const track = document.getElementById(trackId);
    if (!track) return;
    // Scroll by one card width
    const card = track.firstElementChild;
    const step = card ? card.offsetWidth + 20 : 300;
    track.scrollBy({ left: dir * step, behavior: 'smooth' });
}

// ─── WHY HONEYBEE EXPLAINER MODAL ───
let explainerCurrentSlide = 0;
const EXPLAINER_TOTAL = 4;
let explainerTimer = null;
const EXPLAINER_AUTO_MS = 5000; // auto-advance every 5s

function openExplainerModal() {
    const overlay = document.getElementById('explainerOverlay');
    if (!overlay) return;
    overlay.classList.add('open');
    document.body.classList.add('modal-open'); document.body.style.overflow = 'hidden';
    explainerCurrentSlide = 0;
    renderExplainerSlide(0);
    startExplainerTimer();
}

function closeExplainerModal(e) {
    const overlay = document.getElementById('explainerOverlay');
    if (!overlay) return;
    overlay.classList.remove('open');
    document.body.classList.remove('modal-open'); document.body.style.overflow = '';
    stopExplainerTimer();
}

function renderExplainerSlide(idx) {
    const slides = document.querySelectorAll('.explainer-slide');
    const dots = document.querySelectorAll('.enav-dot');
    const track = document.getElementById('epTrack');
    const prevBtn = document.getElementById('ePrev');
    const nextBtn = document.getElementById('eNext');

    slides.forEach((s, i) => {
        s.style.display = i === idx ? 'block' : 'none';
        if (i === idx) {
            s.style.animation = 'none';
            void s.offsetWidth;
            s.style.animation = '';
        }
    });

    dots.forEach((d, i) => d.classList.toggle('active', i === idx));
    if (track) track.style.width = (((idx + 1) / EXPLAINER_TOTAL) * 100) + '%';
    if (prevBtn) prevBtn.disabled = idx === 0;
    if (nextBtn) nextBtn.disabled = idx === EXPLAINER_TOTAL - 1;
    explainerCurrentSlide = idx;
}

function explainerNav(dir) {
    const next = explainerCurrentSlide + dir;
    if (next < 0 || next >= EXPLAINER_TOTAL) return;
    renderExplainerSlide(next);
    resetExplainerTimer();
}

function goExplainerSlide(idx) {
    renderExplainerSlide(idx);
    resetExplainerTimer();
}

function startExplainerTimer() {
    stopExplainerTimer();
    explainerTimer = setInterval(() => {
        const next = explainerCurrentSlide + 1;
        if (next < EXPLAINER_TOTAL) {
            renderExplainerSlide(next);
        } else {
            stopExplainerTimer();
        }
    }, EXPLAINER_AUTO_MS);
}

function stopExplainerTimer() {
    if (explainerTimer) { clearInterval(explainerTimer); explainerTimer = null; }
}

function resetExplainerTimer() {
    stopExplainerTimer();
    startExplainerTimer();
}

// Keyboard support for explainer modal
document.addEventListener('keydown', (e) => {
    const overlay = document.getElementById('explainerOverlay');
    if (!overlay || !overlay.classList.contains('open')) return;
    if (e.key === 'Escape') closeExplainerModal();
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') explainerNav(1);
    if (e.key === 'ArrowLeft'  || e.key === 'ArrowUp')   explainerNav(-1);
});

// ─── HERO CAROUSEL ───
let hcsCurrentSlide = 0;
const HCS_TOTAL = 5;
let hcsTimer = null;
const HCS_AUTO_MS = 5000;

function renderHcsSlide(idx) {
    const track = document.getElementById('hcsTrack');
    const dots = document.querySelectorAll('.hcs-dot');
    const prog = document.getElementById('hcsProgressBar');
    if (!track) return;

    // Move track (-0%, -25%, -50%, -75%)
    track.style.transform = `translateX(-${(idx * 100) / HCS_TOTAL}%)`;

    // Update dots
    dots.forEach((d, i) => d.classList.toggle('active', i === idx));

    // Update progress bar
    if (prog) prog.style.width = (((idx + 1) / HCS_TOTAL) * 100) + '%';

    // Prevent prev/next when out of bounds
    document.getElementById('hcsPrev').disabled = (idx === 0);
    document.getElementById('hcsNext').disabled = (idx === HCS_TOTAL - 1);

    const countPill = document.getElementById('hcsCounterPill');
    if (countPill) countPill.textContent = (idx + 1) + ' / ' + HCS_TOTAL;

    hcsCurrentSlide = idx;
}

function hcsNav(dir) {
    const next = hcsCurrentSlide + dir;
    if (next < 0 || next >= HCS_TOTAL) return;
    renderHcsSlide(next);
    resetHcsTimer();
}

function hcsGoTo(idx) {
    renderHcsSlide(idx);
    resetHcsTimer();
}

function initSwipes() {
    // Hero Carousel Swipes
    const hcsTrack = document.getElementById('hcsTrack');
    if (hcsTrack) {
        let sx = 0;
        hcsTrack.addEventListener('touchstart', e => { sx = e.changedTouches[0].screenX; }, {passive:true});
        hcsTrack.addEventListener('touchend', e => {
            let ex = e.changedTouches[0].screenX;
            if (sx - ex > 40) hcsNav(1);
            if (ex - sx > 40) hcsNav(-1);
        }, {passive:true});
    }
}

function startHcsTimer() {
    stopHcsTimer();
    hcsTimer = setInterval(() => {
        let next = hcsCurrentSlide + 1;
        if (next >= HCS_TOTAL) next = 0; // loop back to start
        renderHcsSlide(next);
    }, HCS_AUTO_MS);
}

function stopHcsTimer() {
    if (hcsTimer) { clearInterval(hcsTimer); hcsTimer = null; }
}

function resetHcsTimer() {
    stopHcsTimer();
    startHcsTimer();
}

// Init carousel on load if it exists
document.addEventListener('DOMContentLoaded', () => {
    if (document.getElementById('hcsTrack')) {
        renderHcsSlide(0);
        startHcsTimer();
    }
});





// ─── CATEGORY NAVIGATION HELPER ───
function goToCategoryStream(stream) {
    const tab = document.getElementById('tab-' + stream);
    if (tab) {
        switchStream(stream, tab);
    }
    const target = document.getElementById('streams');
    if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
}

// ─── HOMEPAGE INSTAGRAM REEL CONTROLLER ───
function playHomeReel() {
    const video = document.getElementById('homeReelPlayer');
    const overlay = document.getElementById('homeReelPlayOverlay');
    if (!video) return;
    if (video.paused) {
        video.muted = false;
        video.play().then(() => {
            if (overlay) overlay.style.opacity = '0';
            setTimeout(() => { if (overlay) overlay.style.display = 'none'; }, 200);
        }).catch(err => {
            console.log('Play attempt thwarted, trying muted play:', err);
            video.muted = true;
            video.play();
            if (overlay) overlay.style.display = 'none';
        });
    } else {
        video.pause();
        if (overlay) {
            overlay.style.display = 'flex';
            overlay.style.opacity = '1';
        }
    }
}


document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
        closeImageLightbox();
        closeDetailModal();
    }
});
