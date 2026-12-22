/* ═══════════════════════════════════════════════════════════
   HoneyBee Learning — Public Bee Points System
   Supabase-powered loyalty lookup & masked leaderboard.
   Admin management lives in js/admin-dashboard.js.
   ═══════════════════════════════════════════════════════════ */

const _hblCfg = (typeof window !== 'undefined' && window.HBL_CONFIG) ? window.HBL_CONFIG : {};
const SUPABASE_URL = _hblCfg.SUPABASE_URL || '';
const SUPABASE_ANON_KEY = _hblCfg.SUPABASE_ANON_KEY || '';

const IS_DEMO_MODE = !SUPABASE_URL || !SUPABASE_ANON_KEY || SUPABASE_URL === 'YOUR_SUPABASE_URL_HERE';

let supabaseClient = null;
if (!IS_DEMO_MODE && typeof window !== 'undefined' && window.supabase) {
  try {
    supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
  } catch (e) {
    console.warn('Supabase init failed:', e);
  }
}

const DEMO_CUSTOMERS = [
  { id: '1', name: 'Deepa Rajan', mobile: '7654321098', points: 580, total_orders: 8, total_spent: 3200 },
  { id: '2', name: 'Priya Kumar', mobile: '9876543210', points: 340, total_orders: 5, total_spent: 1850 },
  { id: '3', name: 'Meena Krishnan', mobile: '8432109876', points: 220, total_orders: 4, total_spent: 1100 },
  { id: '4', name: 'Anita Sharma', mobile: '8765432109', points: 120, total_orders: 2, total_spent: 650 },
  { id: '5', name: 'Sunita Patel', mobile: '9543210987', points: 70, total_orders: 1, total_spent: 450 }
];

const REDEMPTION_REWARDS = [
  { points: 60, reward: 'Free Stationery Set', icon: '✏️' },
  { points: 100, reward: '₹45 OFF (Min ₹199 order)', icon: '💸' },
  { points: 150, reward: 'Free Activity Sheets', icon: '📄' },
  { points: 200, reward: '₹50 OFF (Min ₹399 order)', icon: '💰' },
  { points: 300, reward: 'Free Reusable Practice Worksheet', icon: '📋' },
  { points: 400, reward: '₹75 OFF (Min ₹599 order)', icon: '🏷️' },
  { points: 500, reward: 'FREE Mini Activity Book (Special Reward)', icon: '📚' },
  { points: 1000, reward: 'Free Activity Book (Special Reward)', icon: '🎁' }
];

function isMissingRpcError(err) {
  if (!err) return false;
  const msg = String(err.message || err.details || '');
  return err.code === 'PGRST202' || err.code === '42883' || msg.includes('Could not find the function');
}

function renderRedeemGrid() {
  const grid = document.getElementById('redeemGrid');
  if (!grid) return;
  grid.innerHTML = REDEMPTION_REWARDS.map(item => `
    <div class="bp-redeem-card" role="listitem">
      <span class="bp-redeem-icon" aria-hidden="true">${item.icon}</span>
      <div class="bp-redeem-points">${item.points}</div>
      <div class="bp-redeem-pts-label">Bee Points</div>
      <hr class="bp-redeem-divider">
      <div class="bp-redeem-reward">${item.reward}</div>
      <a href="index.html#streams" class="bp-redeem-order-btn">Shop to Earn 🛍️</a>
    </div>
  `).join('');
}

async function loadLeaderboard() {
  const board = document.getElementById('leaderboardList');
  if (!board) return;

  try {
    let top5 = [];

    if (IS_DEMO_MODE) {
      await delay(300);
      top5 = [...DEMO_CUSTOMERS].sort((a, b) => b.points - a.points).slice(0, 5);
    } else if (!supabaseClient) {
      throw new Error('Service unavailable');
    } else {
      const rpcRes = await supabaseClient.rpc('get_bee_points_leaderboard');
      if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        top5 = rpcRes.data.map(r => ({
          name: r.masked_name,
          points: r.points,
          isMasked: true
        }));
      } else if (isMissingRpcError(rpcRes.error)) {
        // Legacy fallback only when RPC has not been installed yet
        const { data, error } = await supabaseClient
          .from('bee_points_customers')
          .select('name, points')
          .order('points', { ascending: false })
          .limit(5);
        if (error) throw error;
        top5 = data || [];
      } else {
        throw rpcRes.error || new Error('Leaderboard query failed');
      }
    }

    if (top5.length === 0) {
      board.innerHTML = '<p style="text-align:center;color:rgba(255,255,255,0.65);font-size:0.9rem;padding:20px;">No leaderboard entries available right now. Check your points above! 🐝</p>';
      return;
    }

    const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣'];
    const colors = ['#FFD700', '#C0C0C0', '#CD7F32', 'rgba(255,255,255,0.75)', 'rgba(255,255,255,0.65)'];

    board.innerHTML = top5.map((c, i) => `
      <div class="bp-leader-row" style="animation-delay:${i * 0.1}s">
        <span class="bp-leader-medal">${medals[i]}</span>
        <div class="bp-leader-info">
          <div class="bp-leader-name">${c.isMasked ? escapeHtml(c.name) : escapeHtml(maskName(c.name))}</div>
        </div>
        <div class="bp-leader-pts" style="color:${colors[i]}">${Number(c.points).toLocaleString('en-IN')} <span style="font-size:0.75rem;opacity:0.7;">pts</span></div>
      </div>
    `).join('');
  } catch (err) {
    console.error('Leaderboard error:', err);
    // Never substitute fake customer records on live failure
    board.innerHTML = '<p style="text-align:center;color:rgba(255,255,255,0.65);font-size:0.88rem;padding:20px;">Leaderboard is temporarily unavailable. Use the mobile lookup above to check your points.</p>';
  }
}

function maskName(name) {
  if (!name) return '—';
  const parts = String(name).trim().split(/\s+/);
  if (parts.length === 1) return parts[0];
  return parts[0] + ' ' + parts[1].charAt(0) + '.';
}

async function lookupPoints(e) {
  e.preventDefault();
  const mobile = document.getElementById('mobileInput').value.trim();
  const errorEl = document.getElementById('lookupError');
  const resultEl = document.getElementById('pointsResult');
  const btn = document.getElementById('lookupBtn');
  const btnText = document.getElementById('lookupBtnText');

  errorEl.style.display = 'none';
  resultEl.style.display = 'none';

  if (!/^[0-9]{10}$/.test(mobile)) {
    showLookupError('Please enter a valid 10-digit mobile number.');
    return;
  }

  btnText.innerHTML = '<span class="bp-spinner" style="width:18px;height:18px;border-width:2.5px;vertical-align:middle;margin-right:6px;"></span> Checking...';
  btn.disabled = true;

  try {
    let customer = null;

    if (IS_DEMO_MODE) {
      await delay(400);
      customer = DEMO_CUSTOMERS.find(c => c.mobile === mobile) || null;
    } else if (!supabaseClient) {
      throw new Error('Service unavailable');
    } else {
      const rpcRes = await supabaseClient.rpc('lookup_bee_points', { p_mobile: mobile });
      if (!rpcRes.error && Array.isArray(rpcRes.data)) {
        customer = rpcRes.data[0] || null;
      } else if (isMissingRpcError(rpcRes.error)) {
        // Legacy fallback only when RPC has not been installed yet
        const { data, error } = await supabaseClient
          .from('bee_points_customers')
          .select('name, points, total_orders, total_spent')
          .eq('mobile', mobile)
          .single();
        if (error && error.code !== 'PGRST116') throw error;
        customer = data || null;
      } else {
        throw rpcRes.error || new Error('Lookup failed');
      }
    }

    if (window.HBLTracker) {
      window.HBLTracker.track('bee_points_lookup_performed', {
        productCategory: 'Bee Points',
        dedupeKey: 'bpl_' + Math.floor(Date.now() / 2000),
        metadata: { found: Boolean(customer) }
      });
    }

    if (!customer) {
      showLookupError('📱 No account found for this number. Place an order via our order form to start earning Bee Points!');
    } else {
      displayCustomerResult(customer);
    }
  } catch (err) {
    console.error('Lookup error:', err);
    showLookupError('Unable to check points right now. Please try again or contact us via our order form.');
  } finally {
    btnText.textContent = 'Check My Points 🐝';
    btn.disabled = false;
  }
}

function showLookupError(msg) {
  const el = document.getElementById('lookupError');
  if (!el) return;
  el.textContent = msg;
  el.style.display = 'block';
}

function displayCustomerResult(customer) {
  document.getElementById('resultName').textContent = customer.name;
  document.getElementById('resultPoints').textContent = '0';
  document.getElementById('resultOrders').textContent = customer.total_orders;
  document.getElementById('resultSpent').textContent = '₹' + Number(customer.total_spent).toLocaleString('en-IN');
  document.getElementById('pointsResult').style.display = 'block';
  animateCounter('resultPoints', customer.points);
}

function animateCounter(elementId, targetValue) {
  const el = document.getElementById(elementId);
  if (!el) return;
  let current = 0;
  const steps = 55;
  const increment = targetValue / steps;
  const timer = setInterval(() => {
    current += increment;
    if (current >= targetValue) { current = targetValue; clearInterval(timer); }
    el.textContent = Math.floor(current).toLocaleString('en-IN');
  }, 22);
}

function escapeHtml(str) {
  return String(str || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#039;');
}

function delay(ms) {
  return new Promise(r => setTimeout(r, ms));
}

function restrictMobileInput(e) {
  e.target.value = e.target.value.replace(/[^0-9]/g, '');
}

function initBeePoints() {
  renderRedeemGrid();
  loadLeaderboard();

  const lookupForm = document.getElementById('lookupForm');
  if (lookupForm) {
    lookupForm.removeEventListener('submit', lookupPoints);
    lookupForm.addEventListener('submit', lookupPoints);
  }

  const mobileInput = document.getElementById('mobileInput');
  if (mobileInput) {
    mobileInput.removeEventListener('input', restrictMobileInput);
    mobileInput.addEventListener('input', restrictMobileInput);
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initBeePoints);
} else {
  initBeePoints();
}
