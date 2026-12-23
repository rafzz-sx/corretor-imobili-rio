// ============================================================
//  SCRIPT.JS v5.0 — Leandro Bomfim Imóveis
//  Catálogo, Vitrine Home, Modal CRO, Validação de Vídeo & Helpers
// ============================================================

// ── Firebase ──────────────────────────────────────────────
let db = null;
function initFirebase() {
    if (typeof firebase === 'undefined' || typeof firebaseConfig === 'undefined') return;
    if (!firebase.apps.length) firebase.initializeApp(firebaseConfig);
    db = firebase.firestore();
    if (window._secureLog) window._secureLog('🔥 Firebase pronto');
}
initFirebase();

// ── Helpers locais com fallback para config.js ─────────────
const _H = () => window.LBHelpers || {};
const _CFG = () => window.SITE_CONFIG || {};

function safeEl(id) { return document.getElementById(id) || null; }
function safeText(id, v) { const el = safeEl(id); if (el) el.textContent = v; }
function safeHTML(id, v) { const el = safeEl(id); if (el) el.innerHTML = v; }
function safeAttr(id, attr, v) { const el = safeEl(id); if (el) el.setAttribute(attr, v); }

function escapeHtml(str) {
    if (_H().escapeHtml) return _H().escapeHtml(str);
    if (str == null) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

function pluralize(count, singular, plural) {
    if (_H().pluralize) return _H().pluralize(count, singular, plural);
    return Number(count) === 1 ? singular : plural;
}

function getFallbackImg(kind, label) {
    if (_H().getImageFallbackDataUri) return _H().getImageFallbackDataUri({ kind, label });
    return '';
}

function formatPropertyPrice(imo) {
    if (_H().formatPropertyPrice) return _H().formatPropertyPrice(imo);
    const n = parseFloat(imo && imo.preco);
    return Number.isFinite(n) && n > 0
        ? { display: 'R$ ' + Math.round(n).toLocaleString('pt-BR'), numericPrice: n, hasPrice: true }
        : { display: 'Sob consulta', numericPrice: 0, hasPrice: false };
}

function getPropertyBadges(imo) {
    if (_H().getPropertyBadges) return _H().getPropertyBadges(imo);
    return imo && imo.precoModo === 'lancamento' ? ['Lançamento'] : [];
}

function getPropertyWhatsAppCTA(imo) {
    if (_H().getPropertyWhatsAppCTA) return _H().getPropertyWhatsAppCTA(imo);
    return 'Consultar valor e agendar visita';
}

function buildWhatsAppUrl(msg) {
    if (_H().buildWhatsAppUrl) return _H().buildWhatsAppUrl(msg);
    const num = _CFG().whatsappNumber || '5521981424469';
    return `https://wa.me/${num}?text=${encodeURIComponent(msg || '')}`;
}

function getValidVideos(imo) {
    if (_H().getValidVideos) return _H().getValidVideos(imo);
    return [];
}

// ── Globais ────────────────────────────────────────────────
let imoveis = [];
let imoveisCarregados = false;
const FAVORITOS_KEY = '_lb_favoritos';

// ── Cache sessionStorage (2 min) ───────────────────────────
const _CACHE_KEY = '_lb_imoveis_v4';
const _CACHE_TTL = 2 * 60 * 1000;

function _saveImoveisCache(data) {
    try { sessionStorage.setItem(_CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); } catch (_) { }
}
function _loadImoveisCache() {
    try {
        const raw = sessionStorage.getItem(_CACHE_KEY);
        if (!raw) return null;
        const { ts, data } = JSON.parse(raw);
        if (!data || !data.length || Date.now() - ts > _CACHE_TTL) {
            sessionStorage.removeItem(_CACHE_KEY);
            return null;
        }
        return data;
    } catch (_) { return null; }
}

// ── Config do site (cache) ─────────────────────────────────
let _siteCfg = null;
async function loadSiteCfgCached() {
    if (_siteCfg) return _siteCfg;
    try {
        const cached = sessionStorage.getItem('_lb_site_cfg');
        if (cached) _siteCfg = JSON.parse(cached);
    } catch { }
    if (_siteCfg || !db) return _siteCfg || {};
    try {
        const doc = await db.collection('config').doc('site').get();
        _siteCfg = doc.exists ? (doc.data() || {}) : {};
        try { sessionStorage.setItem('_lb_site_cfg', JSON.stringify(_siteCfg)); } catch { }
    } catch {
        _siteCfg = _siteCfg || {};
    }
    return _siteCfg;
}

// Estado dos filtros de região/bairro
const filtroState = {
    region: null,      // 'zona-sul' | 'barra-recreio' | null
    bairro: null,      // nome exato do bairro ou null
    tipo: null,        // 'Terreno' | null
};

const REGIOES = (_CFG().regions) || {
    'zona-sul': ['Ipanema', 'Leblon', 'Copacabana', 'Botafogo', 'Flamengo', 'Lagoa', 'Jardim Botânico', 'Gávea', 'Humaitá', 'Laranjeiras', 'Urca', 'São Conrado'],
    'barra-recreio': [
        'Barra da Tijuca', 'Barra Olímpica', 'Recreio dos Bandeirantes',
        'Jacarepaguá', 'Vargem Grande', 'Vargem Pequena',
        'Pedra de Guaratiba', 'Grumari', 'Camorim', 'Taquara', 'Curicica', 'Joá', 'Itanhangá',
    ],
};

function isPubliclyVisible(imo, includeSold) {
    if (!imo) return false;
    const st = imo.status || 'disponivel';
    if (st === 'oculto') return false;
    if (!includeSold && (st === 'vendido' || st === 'alugado')) return false;
    return true;
}

// ══════════════════════════════════════════════════════════
//  TOAST SYSTEM
// ══════════════════════════════════════════════════════════
function showToast(message, type = 'success', duration = 3000) {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const icons = {
        success: 'fa-check-circle',
        error: 'fa-exclamation-circle',
        warning: 'fa-exclamation-triangle',
        info: 'fa-info-circle',
        'favorito-toast': 'fa-heart',
    };
    const toast = document.createElement('div');
    toast.className = `toast ${type}`;
    toast.innerHTML = `<i class="fas ${icons[type] || icons.success}" aria-hidden="true"></i><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.style.animation = 'toastOut 0.3s ease forwards';
        setTimeout(() => {
            toast.remove();
            if (!container.children.length) container.remove();
        }, 300);
    }, duration);
}

// ══════════════════════════════════════════════════════════
//  NOTIFICAÇÕES TEMPO REAL (fila gerenciada e sanitizada)
// ══════════════════════════════════════════════════════════
const _notifQ = [];
let _notifActive = false;

function showNotification(title, body, color = 'blue') {
    _notifQ.push({ title, body, color });
    if (!_notifActive) _nextNotif();
}

function _nextNotif() {
    if (!_notifQ.length) { _notifActive = false; return; }
    _notifActive = true;
    const { title, body, color } = _notifQ.shift();
    const colors = { blue: 'var(--primary)', green: '#22c55e', amber: '#f59e0b', red: '#ef4444', purple: '#a855f7' };
    const c = colors[color] || colors.blue;

    let el = document.getElementById('_realtime-notif');
    if (!el) {
        el = document.createElement('div');
        el.id = '_realtime-notif';
        Object.assign(el.style, {
            position: 'fixed', bottom: '5.6rem', right: '1.25rem', zIndex: '9999',
            minWidth: '250px', maxWidth: '320px',
            background: 'var(--bg-card, #111)', borderRadius: '14px',
            padding: '.9rem 1.1rem',
            boxShadow: '0 8px 32px rgba(0,0,0,.6)',
            display: 'flex', gap: '.75rem', alignItems: 'flex-start',
            transform: 'translateX(calc(100% + 2.5rem))',
            transition: 'transform .35s cubic-bezier(.22,1,.36,1)',
            willChange: 'transform',
        });
        document.body.appendChild(el);
    }

    el.style.transition = 'none';
    el.style.transform = 'translateX(calc(100% + 2.5rem))';
    el.style.borderLeft = `3px solid ${c}`;
    el.innerHTML = `
        <div style="width:8px;height:8px;border-radius:50%;background:${c};margin-top:.3rem;
            flex-shrink:0;box-shadow:0 0 6px ${c};"></div>
        <div>
            <div style="font-weight:600;font-size:.82rem;color:#f1f5f9;">${escapeHtml(title)}</div>
            <div style="font-size:.74rem;color:rgba(255,255,255,.58);margin-top:.1rem;">${escapeHtml(body)}</div>
        </div>`;

    void el.offsetWidth;
    el.style.transition = 'transform .35s cubic-bezier(.22,1,.36,1)';
    el.style.transform = 'translateX(0)';

    const hideTimer = setTimeout(() => {
        el.style.transform = 'translateX(calc(100% + 2.5rem))';
        setTimeout(() => { _notifActive = false; _nextNotif(); }, 380);
    }, 4000);

    el.onclick = () => {
        clearTimeout(hideTimer);
        el.style.transform = 'translateX(calc(100% + 2.5rem))';
        setTimeout(() => { _notifActive = false; _nextNotif(); }, 380);
    };
}

// ══════════════════════════════════════════════════════════
//  FAVORITOS
// ══════════════════════════════════════════════════════════
function getFavoritos() { try { return JSON.parse(localStorage.getItem(FAVORITOS_KEY) || '[]'); } catch { return []; } }
function saveFavoritos(f) { try { localStorage.setItem(FAVORITOS_KEY, JSON.stringify(f)); } catch { } }
function isFavorito(id) { return getFavoritos().includes(String(id)); }

function toggleFavorito(id, event) {
    if (event) event.stopPropagation();
    const favs = getFavoritos();
    const sid = String(id);
    const idx = favs.indexOf(sid);
    if (idx === -1) {
        favs.push(sid);
        showToast('Adicionado aos favoritos!', 'favorito-toast');
    } else {
        favs.splice(idx, 1);
        showToast('Removido dos favoritos', 'info');
    }
    saveFavoritos(favs);
    updateFavBtn(id);
    return favs.includes(sid);
}

function updateFavBtn(id) {
    document.querySelectorAll(`.favorito-btn[data-id="${id}"]`).forEach(btn => {
        const fav = isFavorito(id);
        btn.innerHTML = fav ? '<i class="fas fa-heart" aria-hidden="true"></i>' : '<i class="far fa-heart" aria-hidden="true"></i>';
        btn.classList.toggle('favorito-ativo', fav);
        btn.setAttribute('aria-label', fav ? 'Remover dos favoritos' : 'Salvar nos favoritos');
    });
}

// ══════════════════════════════════════════════════════════
//  CARREGAR IMÓVEIS + TEMPO REAL (Catálogo)
// ══════════════════════════════════════════════════════════
let _imoveisUnsubscribe = null;
let _renderDebounceTimer = null;
let _imoveisFirstSnapshot = true;

function normalizeImovelDoc(id, raw) {
    const d = raw || {};
    return {
        id: String(id),
        ...d,
        status: d.status || 'disponivel',
        tipo: d.tipo || 'Apartamento',
        vagas: d.vagas || 0,
        condominio: d.condominio || 0,
        iptu: d.iptu || 0,
        createdAt: d.createdAt || { seconds: 0 },
    };
}

function startImoveisListener() {
    if (_imoveisUnsubscribe || !db) return;

    const cached = _loadImoveisCache();
    if (cached && !imoveisCarregados) {
        imoveis = cached;
        imoveisCarregados = true;
        atualizarContadoresRegiao();
        popularChipsBairros();
        aplicarFiltros();
        hideSkeleton();
    }

    _imoveisUnsubscribe = db.collection('imoveis').onSnapshot(snap => {
        const novos = snap.docs.map(d => normalizeImovelDoc(d.id, d.data()));

        if (!_imoveisFirstSnapshot) {
            snap.docChanges().forEach(change => {
                const dt = change.doc.data();
                if (dt && dt.status === 'oculto') return;
                if (change.type === 'added') showNotification('Novo imóvel', dt.titulo || '', 'green');
                if (change.type === 'modified') showNotification('Imóvel atualizado', dt.titulo || '', 'amber');
                if (change.type === 'removed') showNotification('Imóvel removido', dt.titulo || '', 'red');
            });
        }
        _imoveisFirstSnapshot = false;

        imoveis = novos.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        imoveisCarregados = true;
        _saveImoveisCache(imoveis);

        clearTimeout(_renderDebounceTimer);
        _renderDebounceTimer = setTimeout(() => {
            atualizarContadoresRegiao();
            popularChipsBairros();
            aplicarFiltros();
            hideSkeleton();
        }, 60);
    }, err => {
        console.error('imoveis listener:', err);
        handleImoveisLoadFail();
    });
}

async function carregarImoveis() {
    const gallery = safeEl('gallery');
    if (!gallery) return;
    startImoveisListener();
}

async function handleImoveisLoadFail() {
    const cfg = await loadSiteCfgCached();
    const allowFallback = !!cfg?.conteudoPublico?.fallbackExemplos;
    if (allowFallback) {
        carregarImoveisEstaticos();
        return;
    }
    imoveis = [];
    imoveisCarregados = true;
    atualizarContadoresRegiao();
    popularChipsBairros();
    aplicarFiltros();
    hideSkeleton();
    showToast('Sem conexão com o banco — aguardando imóveis do painel', 'warning', 4200);
}

function carregarImoveisEstaticos() {
    imoveis = [
        { id: '1', bairro: 'Ipanema', quartos: 2, preco: 850000, area: 80, vagas: 1, condominio: 850, iptu: 350, tipo: 'Apartamento', status: 'disponivel', titulo: 'Apartamento Moderno em Ipanema', descricao: 'Lindo apartamento com 2 quartos a poucos passos da praia. Totalmente reformado com acabamentos de alto padrão.', imagem: 'https://remax.azureedge.net/userimages/60/LargeWM/L_b74eaab9-55e3-43c2-8814-06f6152a1f05.jpg', fotos: ['https://remax.azureedge.net/userimages/60/LargeWM/L_b74eaab9-55e3-43c2-8814-06f6152a1f05.jpg'], createdAt: { seconds: Date.now() / 1000 } },
        { id: '2', bairro: 'Barra da Tijuca', quartos: 3, preco: 1200000, area: 140, vagas: 2, condominio: 1200, iptu: 500, tipo: 'Cobertura', status: 'disponivel', titulo: 'Cobertura na Barra da Tijuca', descricao: 'Cobertura ampla com 3 quartos, piscina privativa e acabamentos de altíssimo padrão com vista deslumbrante.', imagem: 'https://imovio.com.br/wp-content/uploads/2023/02/3478296843.jpg', fotos: ['https://imovio.com.br/wp-content/uploads/2023/02/3478296843.jpg'], createdAt: { seconds: Date.now() / 1000 - 100 } },
        { id: '3', bairro: 'Recreio dos Bandeirantes', quartos: 2, preco: 520000, area: 70, vagas: 1, condominio: 600, iptu: 250, tipo: 'Apartamento', status: 'vendido', titulo: 'Apartamento no Recreio', descricao: 'Apartamento compacto e moderno no Recreio, próximo à praia e comércios locais.', imagem: 'https://files.catbox.moe/ihe3p5.png', fotos: ['https://files.catbox.moe/ihe3p5.png'], createdAt: { seconds: Date.now() / 1000 - 200 } },
    ];
    imoveisCarregados = true;
    atualizarContadoresRegiao();
    popularChipsBairros();
    aplicarFiltros();
    hideSkeleton();
}

// ══════════════════════════════════════════════════════════
//  VITRINE DE IMÓVEIS EM DESTAQUE NA HOME (CRO)
// ══════════════════════════════════════════════════════════
function buildPropertyCardHTML(imo, options) {
    const opts = options || {};
    const onHome = !!opts.onHome;
    const isTerreno = imo.tipo === 'Terreno';
    const priceInfo = formatPropertyPrice(imo);
    const badges = getPropertyBadges(imo);
    const isFav = isFavorito(imo.id);

    let statusBadge = '';
    if (imo.status === 'vendido') statusBadge = '<div class="imovel-vendido-badge"><i class="fas fa-check-circle" aria-hidden="true"></i> Vendido</div>';
    else if (imo.status === 'alugado') statusBadge = '<div class="imovel-vendido-badge" style="border-color:var(--primary);color:var(--primary);"><i class="fas fa-key" aria-hidden="true"></i> Alugado</div>';
    else if (imo.status === 'reservado') statusBadge = '<div class="imovel-vendido-badge" style="border-color:var(--warning);color:var(--warning);"><i class="fas fa-clock" aria-hidden="true"></i> Reservado</div>';

    let detailTags = '';
    if (imo.area) detailTags += `<span class="detail-tag"><i class="fas fa-ruler-combined" aria-hidden="true"></i> ${escapeHtml(imo.area)} m²</span>`;
    if (isTerreno) {
        if (imo.frente) detailTags += `<span class="detail-tag"><i class="fas fa-arrows-alt-h" aria-hidden="true"></i> ${escapeHtml(imo.frente)}m frente</span>`;
        if (imo.zoneamento) detailTags += `<span class="detail-tag"><i class="fas fa-layer-group" aria-hidden="true"></i> ${escapeHtml(imo.zoneamento)}</span>`;
        if (imo.topografia) detailTags += `<span class="detail-tag"><i class="fas fa-mountain" aria-hidden="true"></i> ${escapeHtml(imo.topografia)}</span>`;
    } else {
        if (imo.quartos) detailTags += `<span class="detail-tag"><i class="fas fa-bed" aria-hidden="true"></i> ${escapeHtml(imo.quartos)} ${pluralize(imo.quartos, 'qto', 'qtos')}</span>`;
        if (imo.suites) detailTags += `<span class="detail-tag"><i class="fas fa-bath" aria-hidden="true"></i> ${escapeHtml(imo.suites)} ${pluralize(imo.suites, 'suíte', 'suítes')}</span>`;
        if (imo.vagas) detailTags += `<span class="detail-tag"><i class="fas fa-car" aria-hidden="true"></i> ${escapeHtml(imo.vagas)} ${pluralize(imo.vagas, 'vaga', 'vagas')}</span>`;
    }
    if (imo.tipo) detailTags += `<span class="detail-tag">${escapeHtml(imo.tipo)}</span>`;

    const validFotosCount = Array.isArray(imo.fotos) ? imo.fotos.filter(f => String(f || '').trim()).length : (imo.imagem ? 1 : 0);
    const validVideosCount = getValidVideos(imo).length;
    const totalMedia = Math.max(1, validFotosCount + validVideosCount);
    const mediaLabel = validVideosCount > 0
        ? `${totalMedia} ${pluralize(totalMedia, 'mídia', 'mídias')}`
        : `${Math.max(1, validFotosCount)} ${pluralize(Math.max(1, validFotosCount), 'foto', 'fotos')}`;

    const coverSrc = String(imo.imagem || (imo.fotos && imo.fotos[0]) || '').trim() || getFallbackImg('property', imo.bairro || 'Foto em atualização');
    const summaryText = String(imo.legenda || imo.descricao || '').trim();
    const badgesHtml = badges.length
        ? `<div class="imovel-custom-badges">${badges.slice(0, 3).map((b, idx) => {
            const cls = idx === 0 ? '' : (idx === 1 ? ' imovel-selo-pill--blue' : ' imovel-selo-pill--green');
            return `<span class="imovel-selo-pill${cls}">${escapeHtml(b)}</span>`;
        }).join('')}</div>`
        : '';

    const hasModal = !!safeEl('imovel-modal');
    const cardClick = (onHome && !hasModal)
        ? `window.location.href='imoveis.html?imovel=${encodeURIComponent(imo.id)}'`
        : `openModal('${escapeHtml(imo.id)}')`;

    const ctaHtml = (onHome && !hasModal)
        ? `<a href="imoveis.html?imovel=${encodeURIComponent(imo.id)}" class="btn-saiba-mais" onclick="event.stopPropagation()" style="text-decoration:none;">
                <span>Ver detalhes</span><i class="fas fa-arrow-right" aria-hidden="true"></i>
           </a>`
        : `<button type="button" class="btn-saiba-mais" onclick="openModal('${escapeHtml(imo.id)}');event.stopPropagation()">
                <span>${onHome ? 'Ver fotos e detalhes' : 'Saiba Mais'}</span><i class="fas fa-arrow-right" aria-hidden="true"></i>
           </button>`;

    return `
        <article class="imovel" onclick="${cardClick}">
            <div class="imovel-img-wrap">
                <img src="${escapeHtml(coverSrc)}" alt="${escapeHtml(imo.titulo || 'Imóvel')}" loading="lazy" decoding="async" referrerpolicy="no-referrer" width="400" height="300"
                     data-fallback-kind="property" data-fallback-label="${escapeHtml(imo.bairro || 'Foto em atualização')}"
                     onerror="if(window.LBHelpers) window.LBHelpers.applyImageFallback(this,'property',this.dataset.fallbackLabel)">
                ${!onHome ? `<button type="button" class="favorito-btn ${isFav ? 'favorito-ativo' : ''}"
                        data-id="${escapeHtml(imo.id)}"
                        aria-label="${isFav ? 'Remover dos favoritos' : 'Salvar nos favoritos'}"
                        onclick="toggleFavorito('${escapeHtml(imo.id)}', event)">
                    <i class="${isFav ? 'fas' : 'far'} fa-heart" aria-hidden="true"></i>
                </button>` : ''}
                ${imo.bairro ? `<div class="imovel-badge">${escapeHtml(imo.bairro)}</div>` : ''}
                ${imo.destaque ? '<div class="imovel-destaque-badge" style="' + (onHome ? 'right:12px;' : '') + '"><i class="fas fa-star" aria-hidden="true"></i> Destaque</div>' : ''}
                <div class="imovel-fotos-count">
                    <i class="fas ${validVideosCount > 0 ? 'fa-photo-video' : 'fa-images'}" aria-hidden="true"></i> ${mediaLabel}
                </div>
                ${statusBadge}
            </div>
            <div class="imovel-content">
                ${badgesHtml}
                <h3>${escapeHtml(imo.titulo || 'Imóvel selecionado')}</h3>
                <div class="imovel-details-row">${detailTags}</div>
                <p class="imovel-preco">${escapeHtml(priceInfo.display)}</p>
                ${(!isTerreno && imo.condominio) ? `<p class="imovel-condominio"><small>Cond. R$ ${Number(imo.condominio).toLocaleString('pt-BR')}/mês</small></p>` : ''}
                ${(isTerreno && imo.iptu) ? `<p class="imovel-condominio"><small>IPTU R$ ${Number(imo.iptu).toLocaleString('pt-BR')}/ano</small></p>` : ''}
                ${summaryText ? `<p class="imovel-desc">${escapeHtml(summaryText)}</p>` : ''}
                ${ctaHtml}
            </div>
        </article>`;
}

function renderHomeFeatured(list) {
    const grid = safeEl('home-featured-grid');
    const skel = safeEl('home-featured-skeleton');
    const section = safeEl('home-featured-section');

    // Mantém imoveis disponíveis em memória para abrir o Modal direto na Home
    imoveis = list || [];
    imoveisCarregados = true;

    const disponiveis = imoveis.filter(i => isPubliclyVisible(i, false));

    // Atualiza contadores vivos do Explorador de Regiões na Home
    let cZS = 0, cBR = 0, cTer = 0;
    disponiveis.forEach(i => {
        if (REGIOES['zona-sul'].includes(i.bairro)) cZS++;
        else if (REGIOES['barra-recreio'].includes(i.bairro)) cBR++;
        if (i.tipo === 'Terreno') cTer++;
    });
    if (safeEl('home-count-zs')) safeText('home-count-zs', cZS > 0 ? `${cZS} ${pluralize(cZS, 'imóvel', 'imóveis')}` : 'Consultar opções');
    if (safeEl('home-count-br')) safeText('home-count-br', cBR > 0 ? `${cBR} ${pluralize(cBR, 'imóvel', 'imóveis')}` : 'Consultar opções');
    if (safeEl('home-count-terrenos')) safeText('home-count-terrenos', cTer > 0 ? `${cTer} ${pluralize(cTer, 'terreno', 'terrenos')} no Rio` : 'Consultar lotes');

    if (!grid) return;

    if (!disponiveis.length) {
        if (skel) skel.style.display = 'none';
        if (section) section.style.display = 'none';
        return;
    }

    const destaques = disponiveis.filter(i => i.destaque === true);
    const outros = disponiveis.filter(i => i.destaque !== true);
    const maxItems = destaques.length > 3 ? Math.min(6, destaques.length) : 3;
    const selecionados = [...destaques, ...outros].slice(0, maxItems);

    grid.classList.toggle('is-single', selecionados.length === 1);
    grid.classList.toggle('is-duo', selecionados.length === 2);
    grid.classList.toggle('has-signature-lead', selecionados.length >= 3);
    grid.innerHTML = selecionados.map(imo => buildPropertyCardHTML(imo, { onHome: true })).join('');
    if (skel) skel.style.display = 'none';
    grid.style.display = '';
    if (section) section.style.display = '';
}

function loadHomeFeatured() {
    const grid = safeEl('home-featured-grid');
    if (!grid) return;

    const cached = _loadImoveisCache();
    if (cached && cached.length) {
        renderHomeFeatured(cached);
    }

    if (!db) {
        if (!cached) {
            const skel = safeEl('home-featured-skeleton');
            if (skel) skel.style.display = 'none';
            const sec = safeEl('home-featured-section');
            if (sec) sec.style.display = 'none';
        }
        return;
    }

    db.collection('imoveis').get().then(snap => {
        const list = snap.docs
            .map(d => normalizeImovelDoc(d.id, d.data()))
            .sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        _saveImoveisCache(list);
        renderHomeFeatured(list);
    }).catch(() => {
        if (!cached) {
            const sec = safeEl('home-featured-section');
            if (sec) sec.style.display = 'none';
        }
    });
}

// ══════════════════════════════════════════════════════════
//  CONTADORES DAS REGIÕES + PLURALIZAÇÃO DINÂMICA
// ══════════════════════════════════════════════════════════
function atualizarContadoresRegiao() {
    const mostrarVendidos = !!safeEl('mostrar-vendidos')?.checked;
    const lista = imoveis.filter(i => isPubliclyVisible(i, mostrarVendidos));

    let cZS = 0, cBR = 0;
    lista.forEach(i => {
        if (REGIOES['zona-sul'].includes(i.bairro)) cZS++;
        else if (REGIOES['barra-recreio'].includes(i.bairro)) cBR++;
    });

    safeText('count-zona-sul', cZS);
    safeText('count-zona-sul-label', pluralize(cZS, 'imóvel', 'imóveis'));
    safeText('count-barra-recreio', cBR);
    safeText('count-barra-recreio-label', pluralize(cBR, 'imóvel', 'imóveis'));

    const terrenos = lista.filter(i => i.tipo === 'Terreno');
    safeText('count-terrenos', terrenos.length);
    safeText('count-terrenos-label', pluralize(terrenos.length, 'terreno', 'terrenos'));

    // Popula chips de terrenos dinamicamente
    const chipsTerrenos = safeEl('chips-terrenos');
    if (chipsTerrenos) {
        const bairrosTerrenos = [...new Set(terrenos.map(i => i.bairro))].filter(Boolean);
        chipsTerrenos.innerHTML = bairrosTerrenos.map(b =>
            `<span class="rc-chip ${filtroState.bairro === b ? 'ativo' : ''}" data-bairro="${escapeHtml(b)}" onclick="selectBairroChip(event,'${String(b).replace(/'/g, "\\'")}')">${escapeHtml(b)}</span>`
        ).join('');
    }

    // Mostra/oculta card de terrenos e equilibra o grid (3 colunas vs 2 colunas)
    const cardTerrenos = safeEl('card-terrenos');
    const gridRegioes = safeEl('region-cards-grid');
    if (cardTerrenos) {
        const hasTerrenos = terrenos.length > 0;
        cardTerrenos.style.display = hasTerrenos ? '' : 'none';
        if (gridRegioes) gridRegioes.classList.toggle('region-cards--two', !hasTerrenos);
    }

    // Oculta chips sem imóveis nos cards de região (CRO: filtros limpos)
    ['zona-sul', 'barra-recreio'].forEach(reg => {
        const container = safeEl('chips-' + reg);
        if (!container) return;
        container.querySelectorAll('.rc-chip').forEach(chip => {
            const bairroNome = chip.dataset.bairro;
            if (!bairroNome) return;
            const n = lista.filter(i => i.bairro === bairroNome).length;
            chip.title = `${n} ${pluralize(n, 'imóvel', 'imóveis')}`;
            chip.classList.toggle('rc-chip-empty', n === 0 && filtroState.bairro !== bairroNome);
        });
    });
}

// ══════════════════════════════════════════════════════════
//  CHIPS DE BAIRROS DIRETOS (somente com imóveis ativos)
// ══════════════════════════════════════════════════════════
function popularChipsBairros() {
    const row = safeEl('bairros-chips-row');
    const wrap = safeEl('bairros-direct-wrap');
    if (!row) return;

    const mostrarVendidos = !!safeEl('mostrar-vendidos')?.checked;
    const lista = imoveis.filter(i => isPubliclyVisible(i, mostrarVendidos));

    const contagem = {};
    lista.forEach(i => { if (i.bairro) contagem[i.bairro] = (contagem[i.bairro] || 0) + 1; });
    const bairros = Object.entries(contagem).sort((a, b) => b[1] - a[1]);

    if (wrap) wrap.style.display = bairros.length > 0 ? '' : 'none';

    row.innerHTML = bairros.map(([b, n]) => {
        const esc = escapeHtml(b);
        const on = String(b).replace(/'/g, "\\'");
        return `<span class="bchip ${filtroState.bairro === b ? 'ativo' : ''}" data-bairro="${esc}" onclick="selectBairro('${on}')">
            ${esc} <span class="bchip-count">${n}</span>
        </span>`;
    }).join('');
}

// ══════════════════════════════════════════════════════════
//  LÓGICA DE FILTRO POR REGIÃO / BAIRRO / TIPO
// ══════════════════════════════════════════════════════════
function toggleRegion(reg) {
    if (filtroState.region === reg && !filtroState.bairro) {
        filtroState.region = null;
        filtroState.bairro = null;
    } else {
        filtroState.region = reg;
        filtroState.bairro = null;
        filtroState.tipo = null;
        const selTipo = safeEl('tipo');
        if (selTipo && selTipo.value === 'Terreno') selTipo.value = '';
    }
    syncRegionUI();
    aplicarFiltros();
}

function selectBairroChip(event, bairro) {
    event.stopPropagation();
    if (filtroState.bairro === bairro) {
        filtroState.bairro = null;
    } else {
        filtroState.bairro = bairro;
        for (const [reg, lista] of Object.entries(REGIOES)) {
            if (lista.includes(bairro)) { filtroState.region = reg; break; }
        }
    }
    syncRegionUI();
    aplicarFiltros();
}

function selectBairro(bairro) {
    if (filtroState.bairro === bairro) {
        filtroState.bairro = null;
        filtroState.region = null;
    } else {
        filtroState.bairro = bairro;
        filtroState.region = null;
        for (const [reg, lista] of Object.entries(REGIOES)) {
            if (lista.includes(bairro)) { filtroState.region = reg; break; }
        }
    }
    syncRegionUI();
    aplicarFiltros();
}

function toggleTipo(tipo) {
    const sel = safeEl('tipo');
    if (filtroState.tipo === tipo) {
        filtroState.tipo = null;
        if (sel) sel.value = '';
    } else {
        filtroState.tipo = tipo;
        if (sel) sel.value = tipo;
        filtroState.region = null;
        filtroState.bairro = null;
    }
    syncRegionUI();
    aplicarFiltros();
}

function syncRegionUI() {
    ['zona-sul', 'barra-recreio'].forEach(reg => {
        const card = safeEl('card-' + reg);
        if (card) card.classList.toggle('active', filtroState.region === reg);
    });
    const cardTerrenos = safeEl('card-terrenos');
    if (cardTerrenos) cardTerrenos.classList.toggle('active', filtroState.tipo === 'Terreno');

    document.querySelectorAll('.rc-chip').forEach(chip => {
        chip.classList.toggle('ativo', chip.dataset.bairro === filtroState.bairro);
    });
    document.querySelectorAll('.bchip').forEach(chip => {
        chip.classList.toggle('ativo', chip.dataset.bairro === filtroState.bairro);
    });
}

// ══════════════════════════════════════════════════════════
//  FILTROS GERAIS
// ══════════════════════════════════════════════════════════
function ordenarImoveis(lista, criterio) {
    const c = [...lista];
    switch (criterio) {
        case 'destaque': return c.sort((a, b) => (b.destaque ? 1 : 0) - (a.destaque ? 1 : 0) || (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        case 'recentes': return c.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        case 'menor-preco': return c.sort((a, b) => (formatPropertyPrice(a).numericPrice || Infinity) - (formatPropertyPrice(b).numericPrice || Infinity));
        case 'maior-preco': return c.sort((a, b) => (formatPropertyPrice(b).numericPrice || 0) - (formatPropertyPrice(a).numericPrice || 0));
        case 'maior-area': return c.sort((a, b) => parseFloat(b.area || 0) - parseFloat(a.area || 0));
        default: return c;
    }
}

function aplicarFiltros() {
    const quartos = safeEl('quartos')?.value || '';
    const preco = safeEl('preco')?.value || '';
    const tipoSelect = safeEl('tipo')?.value || '';
    const tipoFiltro = tipoSelect || filtroState.tipo || '';
    const ordem = safeEl('ordenar')?.value || 'destaque';
    const vendidos = !!safeEl('mostrar-vendidos')?.checked;
    const busca = (safeEl('busca-texto-top')?.value || '').toLowerCase().trim();

    let filtrados = imoveis.filter(imo => {
        if (!isPubliclyVisible(imo, vendidos)) return false;

        if (filtroState.bairro) {
            if (imo.bairro !== filtroState.bairro) return false;
        } else if (filtroState.region) {
            if (!REGIOES[filtroState.region]?.includes(imo.bairro)) return false;
        }

        const matchQ = !quartos || (quartos === '4' ? parseInt(imo.quartos || 0, 10) >= 4 : String(imo.quartos || '') === quartos);
        const matchT = !tipoFiltro || imo.tipo === tipoFiltro;

        const searchFields = [
            imo.titulo,
            imo.legenda,
            imo.bairro,
            imo.descricao,
            imo.tipo,
            ...(Array.isArray(imo.selos) ? imo.selos : []),
            ...(Array.isArray(imo.diferenciais) ? imo.diferenciais : []),
        ];
        const matchB = !busca || searchFields.some(v => String(v || '').toLowerCase().includes(busca));

        let matchP = true;
        if (preco) {
            const n = formatPropertyPrice(imo).numericPrice;
            if (!n) matchP = false;
            else if (preco === '0-600000') matchP = n <= 600000;
            else if (preco === '600001-1000000') matchP = n > 600000 && n <= 1000000;
            else if (preco === '1000001+') matchP = n > 1000000;
        }

        return matchQ && matchP && matchT && matchB;
    });

    filtrados = ordenarImoveis(filtrados, ordem);

    const bar = safeEl('results-bar-new');
    const txt = safeEl('results-text-new');
    const temFiltro = !!(filtroState.region || filtroState.bairro || filtroState.tipo || quartos || preco || tipoSelect || busca || vendidos);

    if (bar) bar.classList.toggle('vis', true);
    if (txt) {
        const total = filtrados.length;
        let msg = total === 0
            ? 'Nenhum imóvel encontrado com estes filtros'
            : `<strong>${total}</strong> ${pluralize(total, 'imóvel encontrado', 'imóveis encontrados')}`;
        if (filtroState.bairro) msg += ` em <strong>${escapeHtml(filtroState.bairro)}</strong>`;
        else if (filtroState.region) msg += ` na <strong>${filtroState.region === 'zona-sul' ? 'Zona Sul' : 'Barra & Zona Oeste'}</strong>`;
        else if (tipoFiltro === 'Terreno') msg += ` do tipo <strong>Terreno</strong>`;
        txt.innerHTML = msg;
    }

    const btnClear = safeEl('btn-clear-all');
    if (btnClear) btnClear.classList.toggle('vis', temFiltro);

    try {
        const url = new URL(window.location.href);
        if (filtroState.bairro) url.searchParams.set('bairro', filtroState.bairro);
        else url.searchParams.delete('bairro');
        if (filtroState.region) url.searchParams.set('region', filtroState.region);
        else url.searchParams.delete('region');
        ['quartos', 'preco', 'tipo'].forEach(k => {
            const v = safeEl(k)?.value;
            if (v) url.searchParams.set(k, v);
            else url.searchParams.delete(k);
        });
        history.replaceState(null, '', url.toString());
    } catch { }

    renderGallery(filtrados);
    popularChipsBairros();
    atualizarContadoresRegiao();
}

function limparFiltros() {
    filtroState.region = null;
    filtroState.bairro = null;
    filtroState.tipo = null;
    ['quartos', 'preco', 'tipo'].forEach(id => { const el = safeEl(id); if (el) el.value = ''; });
    const mv = safeEl('mostrar-vendidos'); if (mv) mv.checked = false;
    const busca = safeEl('busca-texto-top'); if (busca) busca.value = '';
    syncRegionUI();
    aplicarFiltros();
}

// ══════════════════════════════════════════════════════════
//  RENDERIZAR GALERIA
// ══════════════════════════════════════════════════════════
function renderGallery(lista, containerId = 'gallery') {
    const gallery = safeEl(containerId);
    if (!gallery) return;

    hideSkeleton();

    if (!lista.length) {
        const waOff = buildWhatsAppUrl(_CFG().whatsappMessages?.offMarket || 'Olá Leandro! Não encontrei o imóvel exato no catálogo e gostaria de ajuda.');
        gallery.innerHTML = `
            <div class="empty-state-gallery">
                <div class="empty-state-icon"><i class="fas fa-search" aria-hidden="true"></i></div>
                <h3>Nenhum imóvel encontrado</h3>
                <p>Tente ajustar os filtros ou fale diretamente no WhatsApp para receber opções exclusivas fora do catálogo.</p>
                <div style="display:flex;gap:.75rem;justify-content:center;flex-wrap:wrap;">
                    <button type="button" onclick="limparFiltros()" class="btn-empty-clear">
                        <i class="fas fa-times" aria-hidden="true"></i> Limpar filtros
                    </button>
                    <a href="${waOff}" target="_blank" rel="noopener noreferrer" class="cta-whatsapp-solid" style="padding:.7rem 1.4rem;font-size:.86rem;">
                        <i class="fab fa-whatsapp" aria-hidden="true"></i> Pedir opções no WhatsApp
                    </a>
                </div>
            </div>`;
        return;
    }

    gallery.innerHTML = '';
    const CHUNK_SIZE = 6;
    const temp = document.createElement('div');
    let index = 0;

    function renderChunk() {
        const end = Math.min(index + CHUNK_SIZE, lista.length);
        const frag = document.createDocumentFragment();
        for (let i = index; i < end; i++) {
            temp.innerHTML = buildPropertyCardHTML(lista[i], { onHome: false });
            const node = temp.firstElementChild;
            if (node) frag.appendChild(node);
        }
        gallery.appendChild(frag);
        index = end;
        if (index < lista.length) requestAnimationFrame(renderChunk);
    }

    renderChunk();
}

function hideSkeleton() {
    const skel = safeEl('gallery-skeleton');
    const gal = safeEl('gallery');
    if (skel) skel.style.display = 'none';
    if (gal) gal.style.display = '';
}

// ══════════════════════════════════════════════════════════
//  MODAL DE DETALHES DO IMÓVEL (CRO + VÍDEO VALIDADO)
// ══════════════════════════════════════════════════════════
let currentPhotoIndex = 0;
let currentImovelFotos = [];
let currentImovelVideos = []; // Array de objetos validados de parseVideoUrl()
let currentImovel = null;
let lightboxIndex = 0;
let _modalFocusTrapHandler = null;
let _modalLastFocusEl = null;
const _originalPageTitle = document.title;

function openModal(imovelId) {
    const imo = imoveis.find(i => String(i.id) === String(imovelId));
    if (!imo) return;

    currentImovel = imo;
    window.lbActiveImovel = imo;
    window.lbLastImovel = imo;

    // Apenas fotos com URL não-vazia (ou fallback elegante se não houver nenhuma)
    const rawFotos = Array.isArray(imo.fotos) && imo.fotos.length ? imo.fotos : (imo.imagem ? [imo.imagem] : []);
    const cleanFotos = rawFotos.map(f => String(f || '').trim()).filter(Boolean);
    currentImovelFotos = cleanFotos.length ? cleanFotos : [getFallbackImg('property', imo.bairro || 'Foto em atualização')];

    // APENAS vídeos válidos e suportados (oculta URLs quebradas / não reconhecidas)
    currentImovelVideos = getValidVideos(imo);
    currentPhotoIndex = 0;

    const isTerreno = imo.tipo === 'Terreno';
    const priceInfo = formatPropertyPrice(imo);
    const badges = getPropertyBadges(imo);

    // Selos acima do título (sem duplicação com preço)
    const badgesRow = safeEl('modal-badges-row');
    if (badgesRow) {
        const badgeList = [...badges];
        if (imo.destaque && !badgeList.some(b => /destaque/i.test(b))) badgeList.unshift('Destaque');
        if (imo.status === 'vendido') badgeList.push('Vendido');
        else if (imo.status === 'reservado') badgeList.push('Reservado');
        else if (imo.status === 'alugado') badgeList.push('Alugado');

        badgesRow.innerHTML = badgeList.map((b, idx) => {
            const cls = /destaque/i.test(b) ? ' imovel-selo-pill--amber' : (idx % 2 === 1 ? ' imovel-selo-pill--blue' : '');
            return `<span class="imovel-selo-pill${cls}">${escapeHtml(b)}</span>`;
        }).join('');
        badgesRow.style.display = badgeList.length ? 'flex' : 'none';
    }

    safeText('modal-title', imo.titulo || 'Imóvel');
    safeText('modal-preco', priceInfo.display);

    // Ficha técnica escaneável (exibe apenas dados preenchidos)
    const specsGrid = safeEl('modal-specs-grid');
    if (specsGrid) {
        const specs = [];
        if (imo.bairro) specs.push({ icon: 'fa-map-marker-alt', label: 'Bairro', val: imo.bairro });
        if (imo.area) specs.push({ icon: 'fa-ruler-combined', label: 'Área', val: `${imo.area} m²` });
        if (imo.areaPrivativa) specs.push({ icon: 'fa-vector-square', label: 'Área privativa', val: `${imo.areaPrivativa} m²` });
        if (!isTerreno) {
            if (imo.quartos) specs.push({ icon: 'fa-bed', label: 'Quartos', val: `${imo.quartos} ${pluralize(imo.quartos, 'quarto', 'quartos')}` });
            if (imo.suites) specs.push({ icon: 'fa-bath', label: 'Suítes', val: `${imo.suites} ${pluralize(imo.suites, 'suíte', 'suítes')}` });
            if (imo.banheiros) specs.push({ icon: 'fa-shower', label: 'Banheiros', val: `${imo.banheiros}` });
            if (imo.vagas) specs.push({ icon: 'fa-car', label: 'Vagas', val: `${imo.vagas} ${pluralize(imo.vagas, 'vaga', 'vagas')}` });
            if (imo.condominio) specs.push({ icon: 'fa-building', label: 'Condomínio', val: `R$ ${Number(imo.condominio).toLocaleString('pt-BR')}/mês` });
            if (imo.iptu) specs.push({ icon: 'fa-file-invoice-dollar', label: 'IPTU', val: `R$ ${Number(imo.iptu).toLocaleString('pt-BR')}/mês` });
        } else {
            if (imo.frente) specs.push({ icon: 'fa-arrows-alt-h', label: 'Frente', val: `${imo.frente} m` });
            if (imo.zoneamento) specs.push({ icon: 'fa-layer-group', label: 'Zoneamento', val: imo.zoneamento });
            if (imo.topografia) specs.push({ icon: 'fa-mountain', label: 'Topografia', val: imo.topografia });
            if (imo.iptu) specs.push({ icon: 'fa-file-invoice-dollar', label: 'IPTU', val: `R$ ${Number(imo.iptu).toLocaleString('pt-BR')}/ano` });
        }
        if (imo.previsaoEntrega) specs.push({ icon: 'fa-calendar-check', label: 'Previsão / Entrega', val: imo.previsaoEntrega });
        if (imo.lancamento?.entrada) specs.push({ icon: 'fa-coins', label: 'Entrada', val: `R$ ${Number(imo.lancamento.entrada).toLocaleString('pt-BR')}` });
        if (imo.lancamento?.parcelas) specs.push({ icon: 'fa-list-ol', label: 'Condições', val: imo.lancamento.parcelas });

        specsGrid.innerHTML = specs.map(s => `
            <div class="modal-spec-card">
                <span class="modal-spec-label"><i class="fas ${s.icon}" aria-hidden="true"></i> ${escapeHtml(s.label)}</span>
                <span class="modal-spec-val">${escapeHtml(s.val)}</span>
            </div>
        `).join('');
        specsGrid.style.display = specs.length ? 'grid' : 'none';
    }

    // Tags complementares (andar, sol, posição, mobiliado, localidade)
    const tags = safeEl('modal-tags');
    if (tags) {
        const extraTags = [];
        if (imo.tipo) extraTags.push(`<span class="modal-tag"><i class="fas fa-home" aria-hidden="true"></i> ${escapeHtml(imo.tipo)}</span>`);
        if (imo.andar) extraTags.push(`<span class="modal-tag"><i class="fas fa-layer-group" aria-hidden="true"></i> ${escapeHtml(imo.andar)}º andar${imo.totalAndares ? ' de ' + escapeHtml(imo.totalAndares) : ''}</span>`);
        if (imo.sol) {
            const sm = { manha: 'Sol da manhã', tarde: 'Sol da tarde', 'manha-tarde': 'Sol manhã e tarde', noite: 'Sem sol direto' };
            if (sm[imo.sol]) extraTags.push(`<span class="modal-tag"><i class="fas fa-sun" aria-hidden="true"></i> ${sm[imo.sol]}</span>`);
        }
        if (imo.posicao) extraTags.push(`<span class="modal-tag"><i class="fas fa-compass" aria-hidden="true"></i> ${escapeHtml(imo.posicao.charAt(0).toUpperCase() + imo.posicao.slice(1))}</span>`);
        if (imo.mobiliado && imo.mobiliado !== 'nao') {
            const mm = { semi: 'Semi-mobiliado', sim: 'Mobiliado' };
            if (mm[imo.mobiliado]) extraTags.push(`<span class="modal-tag"><i class="fas fa-couch" aria-hidden="true"></i> ${mm[imo.mobiliado]}</span>`);
        }
        if (imo.localidade) extraTags.push(`<span class="modal-tag"><i class="fas fa-map-pin" aria-hidden="true"></i> ${escapeHtml(imo.localidade)}</span>`);
        tags.innerHTML = extraTags.join('');
        tags.style.display = extraTags.length ? 'flex' : 'none';
    }

    // Diferenciais customizáveis (chips)
    const featWrap = safeEl('modal-features-wrap');
    const featList = safeEl('modal-features-list');
    const diferenciais = Array.isArray(imo.diferenciais) ? imo.diferenciais.filter(Boolean) : [];
    if (featWrap && featList) {
        if (diferenciais.length) {
            featList.innerHTML = diferenciais.map(d => `<span class="modal-feature-chip"><i class="fas fa-check" aria-hidden="true"></i> ${escapeHtml(d)}</span>`).join('');
            featWrap.style.display = 'block';
        } else {
            featList.innerHTML = '';
            featWrap.style.display = 'none';
        }
    }

    // Descrição completa
    const descFull = String(imo.descricao || imo.legenda || '').trim();
    safeText('modal-descricao', descFull);

    // WhatsApp CTA (com nome, bairro, preço e link direto do imóvel)
    const propertyUrl = `${window.location.origin}/imoveis.html?imovel=${encodeURIComponent(imo.id)}`;
    const waCtaText = getPropertyWhatsAppCTA(imo);
    const waMsg = [
        `Olá Leandro! Tenho interesse no imóvel: *${imo.titulo || 'Imóvel'}*`,
        imo.bairro ? `Bairro: ${imo.bairro}` : null,
        `Valor: ${priceInfo.display}`,
        `Link: ${propertyUrl}`,
        'Pode me enviar mais informações e disponibilidade?',
    ].filter(Boolean).join('\n');
    const waHref = buildWhatsAppUrl(waMsg);

    const waLink = safeEl('modal-whatsapp');
    if (waLink) {
        waLink.href = waHref;
        waLink.onclick = () => { if (typeof window.trackWhatsAppClick === 'function') window.trackWhatsAppClick(imo.titulo || imo.id); };
    }
    safeText('modal-whatsapp-label', waCtaText);

    // Barra sticky mobile
    safeText('modal-sticky-price', priceInfo.display);
    const stickyWa = safeEl('modal-sticky-wa');
    if (stickyWa) {
        stickyWa.href = waHref;
        stickyWa.onclick = () => { if (typeof window.trackWhatsAppClick === 'function') window.trackWhatsAppClick('sticky_' + (imo.titulo || imo.id)); };
    }
    safeText('modal-sticky-wa-label', waCtaText.length > 26 ? 'Falar no WhatsApp' : waCtaText);

    // Share
    const shareBtn = safeEl('modal-share-btn');
    if (shareBtn) {
        shareBtn.onclick = function () {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(propertyUrl).then(() => {
                    shareBtn.innerHTML = '<i class="fas fa-check" aria-hidden="true"></i><span>Link copiado!</span>';
                    shareBtn.classList.add('share-copied');
                    setTimeout(() => {
                        shareBtn.innerHTML = '<i class="fas fa-share-alt" aria-hidden="true"></i><span>Compartilhar</span>';
                        shareBtn.classList.remove('share-copied');
                    }, 2400);
                    if (typeof window.trackLinkCopiado === 'function') window.trackLinkCopiado(String(imo.id), imo.titulo);
                });
            }
        };
    }

    const modal = safeEl('imovel-modal');
    if (modal) {
        _modalLastFocusEl = document.activeElement;
        modal.classList.add('active');
        document.body.classList.add('modal-open');
        const container = modal.querySelector('.modal-container');
        if (container) container.scrollTop = 0;

        const focusables = [...modal.querySelectorAll('button,[href],input,select,textarea,[tabindex]:not([tabindex="-1"])')]
            .filter(el => !el.disabled && el.offsetParent !== null);
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (_modalFocusTrapHandler) {
            modal.removeEventListener('keydown', _modalFocusTrapHandler);
            _modalFocusTrapHandler = null;
        }
        if (focusables.length) {
            _modalFocusTrapHandler = (e) => {
                if (e.key !== 'Tab') return;
                if (e.shiftKey) {
                    if (document.activeElement === first) { e.preventDefault(); last.focus(); }
                } else {
                    if (document.activeElement === last) { e.preventDefault(); first.focus(); }
                }
            };
            modal.addEventListener('keydown', _modalFocusTrapHandler);
            requestAnimationFrame(() => { (modal.querySelector('.modal-close') || first)?.focus(); });
        }
    }

    renderModalPhotos({ deferThumbs: true });

    const runSideEffects = () => {
        try {
            const url = new URL(window.location.href);
            url.searchParams.set('imovel', imo.id);
            url.searchParams.delete('id');
            history.replaceState(null, '', url.toString());
            document.title = `${imo.titulo} | Leandro Bomfim`;
        } catch { }
        injectSchemaOrg(imo);
        if (typeof window.trackImovelView === 'function') window.trackImovelView(String(imo.id), imo.titulo, imo.bairro);
        if (typeof window.startImovelView === 'function') window.startImovelView(imo.id, imo.titulo);
    };
    if (typeof requestIdleCallback === 'function') requestIdleCallback(runSideEffects, { timeout: 500 });
    else setTimeout(runSideEffects, 0);
}

function closeModal() {
    const modalTrap = safeEl('imovel-modal');
    if (modalTrap && _modalFocusTrapHandler) {
        modalTrap.removeEventListener('keydown', _modalFocusTrapHandler);
        _modalFocusTrapHandler = null;
    }
    try { _modalLastFocusEl && _modalLastFocusEl.focus && _modalLastFocusEl.focus(); } catch { }
    _modalLastFocusEl = null;

    _modalThumbsToken++;
    const thumbs = safeEl('modal-thumbs');
    if (thumbs) {
        thumbs.classList.remove('modal-thumbs-loading');
        if (_modalThumbScrollHandler) {
            thumbs.removeEventListener('scroll', _modalThumbScrollHandler);
            _modalThumbScrollHandler = null;
        }
    }

    const nativeVideo = document.querySelector('.modal-main-photo-wrap video.lb-modal-video');
    if (nativeVideo) { nativeVideo.pause(); nativeVideo.removeAttribute('src'); nativeVideo.load(); nativeVideo.remove(); }
    document.querySelector('.modal-main-photo-wrap .lb-video-ph')?.remove();
    document.querySelector('.modal-main-photo-wrap .lb-video-spinner')?.remove();
    const iframe = document.querySelector('iframe.modal-video-embed');
    if (iframe) { if (iframe._vfh) window.removeEventListener('message', iframe._vfh); iframe.src = ''; iframe.remove(); }
    // Remove <img> principal ao fechar para não manter <img src=""> ocioso no DOM
    const slot = safeEl('modal-main-media-slot');
    if (slot) slot.replaceChildren();
    else {
        const legacyImg = safeEl('modal-main-photo');
        if (legacyImg) legacyImg.remove();
    }

    closeLightbox();
    const modal = safeEl('imovel-modal');
    if (modal) modal.classList.remove('active');
    document.body.classList.remove('modal-open');
    window.lbActiveImovel = null;

    try {
        const url = new URL(window.location.href);
        url.searchParams.delete('imovel');
        url.searchParams.delete('id');
        history.replaceState(null, '', url.toString());
        document.title = _originalPageTitle || 'Leandro Bomfim | Imóveis no Rio de Janeiro';
    } catch { }
}

// ── Miniaturas e galeria do modal ──────────────────────────
const _MODAL_THUMB_STRIP_W = 98;
const _MODAL_THUMB_WINDOW = 10;
let _modalThumbWinStart = 0;
let _vimeoThumbCache = {};
const _vimeoOembedPending = new Set();
let _modalThumbScrollHandler = null;
let _modalThumbsToken = 0;
const _BLANK_GIF = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

function _ensureVimeoThumb(vimeoId) {
    if (!vimeoId || _vimeoThumbCache[vimeoId] || _vimeoOembedPending.has(vimeoId)) return;
    _vimeoOembedPending.add(vimeoId);
    fetch(`https://vimeo.com/api/oembed.json?url=https://vimeo.com/${vimeoId}&width=640`)
        .then(r => r.json())
        .then(d => {
            if (d.thumbnail_url) _vimeoThumbCache[vimeoId] = d.thumbnail_url;
            const modal = safeEl('imovel-modal');
            if (modal?.classList.contains('active')) renderModalPhotos({ deferThumbs: false });
        })
        .catch(() => { })
        .finally(() => { _vimeoOembedPending.delete(vimeoId); });
}

function _debounce(fn, ms) {
    let t;
    return function (...args) {
        clearTimeout(t);
        t = setTimeout(() => fn.apply(this, args), ms);
    };
}

function _createModalThumbEl(m, idx, loadEager) {
    const thumb = document.createElement('div');
    thumb.className = 'modal-thumb' + (idx === currentPhotoIndex ? ' active' : '');
    thumb.style.position = 'relative';

    if (m.type === 'video') {
        const v = m.video;
        if (v.provider === 'youtube' && v.thumbSmallUrl) {
            const img = document.createElement('img');
            img.alt = 'Vídeo do imóvel';
            img.decoding = 'async';
            img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:8px;display:block;';
            img.src = loadEager || idx < 2 ? v.thumbSmallUrl : _BLANK_GIF;
            if (!loadEager && idx >= 2) img.dataset.src = v.thumbSmallUrl;
            thumb.appendChild(img);
            const ic = document.createElement('div');
            ic.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35);border-radius:8px;pointer-events:none;';
            ic.innerHTML = '<i class="fab fa-youtube" style="color:#ff0000;font-size:1.3rem;"></i>';
            thumb.appendChild(ic);
        } else if (v.provider === 'vimeo' && _vimeoThumbCache[v.id]) {
            const vi = document.createElement('img');
            vi.src = _vimeoThumbCache[v.id];
            vi.alt = 'Vídeo do imóvel';
            vi.decoding = 'async';
            vi.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:8px;display:block;';
            thumb.appendChild(vi);
            const vic = document.createElement('div');
            vic.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.35);border-radius:8px;pointer-events:none;';
            vic.innerHTML = '<i class="fas fa-play-circle" style="color:#1ab7ea;font-size:1.1rem;"></i>';
            thumb.appendChild(vic);
        } else {
            if (v.provider === 'vimeo') _ensureVimeoThumb(v.id);
            thumb.innerHTML = `
                <div style="width:100%;height:100%;background:linear-gradient(135deg,#0d1520,#1a2a40);
                     display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;border-radius:8px;">
                    <i class="fas fa-play-circle" style="color:var(--primary);font-size:1.15rem;"></i>
                    <span style="font-size:.5rem;color:rgba(255,255,255,.55);letter-spacing:.05em;">VÍDEO</span>
                </div>`;
        }
    } else {
        const img = document.createElement('img');
        img.alt = `Foto ${idx + 1}`;
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.style.cssText = 'width:100%;height:100%;object-fit:cover;border-radius:8px;display:block;';
        img.onerror = function () {
            if (_H().applyImageFallback) _H().applyImageFallback(this, 'property', 'Foto');
        };
        if (loadEager || idx < 4) {
            img.src = m.src;
        } else {
            img.dataset.src = m.src;
            img.src = _BLANK_GIF;
            img.style.background = '#111827';
        }
        thumb.appendChild(img);
    }

    thumb.addEventListener('click', () => {
        const lazyImg = thumb.querySelector('img[data-src]');
        if (lazyImg) { lazyImg.src = lazyImg.dataset.src; delete lazyImg.dataset.src; }
        currentPhotoIndex = idx;
        renderModalPhotos();
    });
    return thumb;
}

function _scheduleModalThumbsFill(thumbs, medias) {
    if (_modalThumbScrollHandler) {
        thumbs.removeEventListener('scroll', _modalThumbScrollHandler);
        _modalThumbScrollHandler = null;
    }
    const token = ++_modalThumbsToken;
    thumbs.replaceChildren();
    thumbs.classList.add('modal-thumbs-loading');
    requestAnimationFrame(() => {
        if (token !== _modalThumbsToken) return;
        thumbs.classList.remove('modal-thumbs-loading');
        _fillModalThumbs(thumbs, medias, { scrollSmooth: false });
    });
}

function _fillModalThumbs(thumbs, medias, thumbOpts) {
    const scrollSmooth = thumbOpts && thumbOpts.scrollSmooth !== false;
    if (_modalThumbScrollHandler) {
        thumbs.removeEventListener('scroll', _modalThumbScrollHandler);
        _modalThumbScrollHandler = null;
    }
    thumbs.style.paddingLeft = '';
    thumbs.style.paddingRight = '';

    const total = medias.length;
    thumbs.style.display = total > 1 ? 'flex' : 'none';
    if (total <= 1) return;

    const useVirtual = total > _MODAL_THUMB_WINDOW * 2;
    if (!useVirtual) {
        thumbs.innerHTML = '';
        medias.forEach((m, idx) => {
            thumbs.appendChild(_createModalThumbEl(m, idx, idx === currentPhotoIndex || idx < 4));
        });
        _setupThumbObserver(thumbs);
        const activeThumb = thumbs.querySelectorAll('.modal-thumb')[currentPhotoIndex];
        if (activeThumb) {
            activeThumb.scrollIntoView({ inline: 'center', behavior: scrollSmooth ? 'smooth' : 'auto', block: 'nearest' });
        }
        return;
    }

    _modalThumbWinStart = Math.max(0, Math.min(currentPhotoIndex - Math.floor(_MODAL_THUMB_WINDOW / 2), total - _MODAL_THUMB_WINDOW));
    const winEnd = Math.min(_modalThumbWinStart + _MODAL_THUMB_WINDOW, total);
    thumbs.style.paddingLeft = `${_modalThumbWinStart * _MODAL_THUMB_STRIP_W}px`;
    thumbs.style.paddingRight = `${(total - winEnd) * _MODAL_THUMB_STRIP_W}px`;
    thumbs.innerHTML = '';

    for (let i = _modalThumbWinStart; i < winEnd; i++) {
        thumbs.appendChild(_createModalThumbEl(medias[i], i, i === currentPhotoIndex || i < _modalThumbWinStart + 3));
    }

    const onScroll = _debounce(() => {
        const scrolled = thumbs.scrollLeft;
        const newStart = Math.max(0, Math.min(Math.floor(scrolled / _MODAL_THUMB_STRIP_W) - 2, total - _MODAL_THUMB_WINDOW));
        if (newStart === _modalThumbWinStart) return;
        _modalThumbWinStart = newStart;
        const we = Math.min(_modalThumbWinStart + _MODAL_THUMB_WINDOW, total);
        thumbs.style.paddingLeft = `${_modalThumbWinStart * _MODAL_THUMB_STRIP_W}px`;
        thumbs.style.paddingRight = `${(total - we) * _MODAL_THUMB_STRIP_W}px`;
        thumbs.innerHTML = '';
        for (let j = _modalThumbWinStart; j < we; j++) {
            thumbs.appendChild(_createModalThumbEl(medias[j], j, true));
        }
    }, 80);

    _modalThumbScrollHandler = onScroll;
    thumbs.addEventListener('scroll', onScroll, { passive: true });
}

let _thumbObs = null;
function _setupThumbObserver(container) {
    if (!('IntersectionObserver' in window)) {
        container.querySelectorAll('img[data-src]').forEach(img => { img.src = img.dataset.src; delete img.dataset.src; });
        return;
    }
    if (_thumbObs) _thumbObs.disconnect();
    _thumbObs = new IntersectionObserver((entries) => {
        entries.forEach(e => {
            if (!e.isIntersecting) return;
            const img = e.target;
            if (img.dataset.src) { img.src = img.dataset.src; delete img.dataset.src; }
            _thumbObs.unobserve(img);
        });
    }, { root: container, rootMargin: '60px', threshold: 0 });
    container.querySelectorAll('img[data-src]').forEach(img => _thumbObs.observe(img));
}

function _ensureModalMainImg(mainWrap) {
    let img = safeEl('modal-main-photo');
    if (!img) {
        img = document.createElement('img');
        img.id = 'modal-main-photo';
        img.alt = currentImovel?.titulo ? `Foto de ${currentImovel.titulo}` : 'Foto principal do imóvel';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.dataset.fallbackKind = 'property';
        const slot = safeEl('modal-main-media-slot');
        if (slot) {
            slot.replaceChildren(img);
        } else if (mainWrap) {
            mainWrap.insertBefore(img, mainWrap.firstChild);
        }
    }
    return img;
}

function renderModalPhotos(opts) {
    opts = opts || {};
    const deferThumbs = !!opts.deferThumbs;
    const mainWrap = document.querySelector('.modal-main-photo-wrap');
    const mediaSlot = safeEl('modal-main-media-slot');
    let mainImg = safeEl('modal-main-photo');
    const thumbs = safeEl('modal-thumbs');
    const counter = safeEl('modal-photo-counter');
    if (!mainWrap || !thumbs) return;

    // Lista contendo APENAS fotos e vídeos validados (fotos primeiro ou vídeos válidos no final/início — vamos manter fotos primeiro para abrir logo com a capa e os vídeos válidos logo após, ou manter vídeos válidos se houver!)
    // Mantendo vídeos válidos apenas quando válidos:
    const medias = [];
    currentImovelFotos.forEach(f => medias.push({ type: 'foto', src: f }));
    currentImovelVideos.forEach(v => medias.push({ type: 'video', video: v, src: v.originalUrl }));
    if (!medias.length) return;

    if (currentPhotoIndex >= medias.length) currentPhotoIndex = 0;
    const media = medias[currentPhotoIndex];
    if (counter) counter.textContent = `${currentPhotoIndex + 1} / ${medias.length}`;

    // Esconde setas se houver só 1 mídia
    mainWrap.querySelectorAll('.modal-nav').forEach(btn => {
        btn.style.display = medias.length > 1 ? '' : 'none';
    });

    // Limpa estado anterior
    const oldVideo = mainWrap.querySelector('video.lb-modal-video');
    if (oldVideo) { oldVideo.pause(); oldVideo.removeAttribute('src'); oldVideo.load(); oldVideo.remove(); }
    mainWrap.querySelector('.lb-video-ph')?.remove();
    mainWrap.querySelector('.lb-video-spinner')?.remove();
    const oldIframe = mainWrap.querySelector('iframe.modal-video-embed');
    if (oldIframe) { if (oldIframe._vfh) window.removeEventListener('message', oldIframe._vfh); oldIframe.src = ''; oldIframe.remove(); }
    mainWrap.querySelector('.video-embed-fallback')?.remove();

    if (media.type === 'video' && media.video) {
        if (mainImg) mainImg.style.display = 'none';
        const v = media.video;
        const ph = document.createElement('div');
        ph.className = 'lb-video-ph';

        if (v.provider === 'youtube') {
            ph.innerHTML = `
                <img src="${v.thumbUrl}" alt="Vídeo do imóvel" decoding="async"
                     style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:16px;"
                     onerror="this.style.display='none'">
                <div style="position:absolute;inset:0;background:rgba(0,0,0,.38);border-radius:16px;"></div>
                <div class="lb-play-wrap"><i class="fab fa-youtube" style="color:#ff0000;font-size:2rem;"></i></div>
                <span class="lb-play-label">Clique para reproduzir o vídeo</span>`;
            ph.addEventListener('click', () => {
                ph.remove();
                _openVideoIframe(mainWrap, mainImg, v.embedUrl, v.originalUrl, v.id);
            });
        } else if (v.provider === 'vimeo') {
            ph.innerHTML = `
                <div class="lb-play-wrap"><i class="fas fa-play" style="color:#fff;font-size:1.5rem;margin-left:4px;"></i></div>
                <span class="lb-play-label">Clique para reproduzir o vídeo</span>`;
            if (_vimeoThumbCache[v.id]) {
                const t = document.createElement('img');
                t.src = _vimeoThumbCache[v.id];
                t.alt = '';
                t.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:16px;';
                ph.insertBefore(t, ph.firstChild);
            } else {
                _ensureVimeoThumb(v.id);
            }
            ph.addEventListener('click', () => {
                ph.remove();
                _openGenericIframe(mainWrap, mainImg, v.embedUrl, 'Vimeo');
            });
        } else if (v.provider === 'dailymotion') {
            ph.innerHTML = `
                <img src="${v.thumbUrl}" alt="" decoding="async"
                     style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:16px;"
                     onerror="this.style.display='none'">
                <div style="position:absolute;inset:0;background:rgba(0,0,0,.38);border-radius:16px;"></div>
                <div class="lb-play-wrap"><i class="fas fa-play" style="color:#fff;font-size:1.5rem;margin-left:4px;"></i></div>
                <span class="lb-play-label">Clique para reproduzir o vídeo</span>`;
            ph.addEventListener('click', () => {
                ph.remove();
                _openGenericIframe(mainWrap, mainImg, v.embedUrl, 'Vídeo');
            });
        } else if (v.provider === 'native') {
            ph.innerHTML = `
                <div class="lb-play-wrap"><i class="fas fa-play" style="color:#fff;font-size:1.5rem;margin-left:4px;"></i></div>
                <span class="lb-play-label">Clique para reproduzir o vídeo</span>`;
            ph.addEventListener('click', () => {
                ph.remove();
                _openVideoNative(mainWrap, mainImg, v.embedUrl);
            });
        }
        mainWrap.appendChild(ph);
        if (mediaSlot) mediaSlot.replaceChildren();
    } else if (media.src) {
        mainImg = _ensureModalMainImg(mainWrap);
        mainImg.style.display = 'block';
        mainImg.alt = currentImovel?.titulo ? `Foto de ${currentImovel.titulo}` : 'Foto principal do imóvel';
        if (_H().setImgSrcSafely) {
            _H().setImgSrcSafely(mainImg, media.src, 'property', currentImovel?.bairro || 'Foto em atualização');
        } else {
            delete mainImg.dataset.lbFallbackApplied;
            delete mainImg.dataset.lbRetried;
            mainImg.classList.remove('lb-img-fallback');
            mainImg.referrerPolicy = 'no-referrer';
            mainImg.src = media.src;
        }
        mainImg.onerror = () => {
            if (_H().applyImageFallback) _H().applyImageFallback(mainImg, 'property', currentImovel?.bairro || 'Foto em atualização');
        };
        mainImg.style.cursor = 'zoom-in';
        mainImg.onclick = () => openLightbox(currentPhotoIndex);
    }

    if (deferThumbs) _scheduleModalThumbsFill(thumbs, medias);
    else {
        _modalThumbsToken++;
        thumbs.classList.remove('modal-thumbs-loading');
        _fillModalThumbs(thumbs, medias, { scrollSmooth: true });
    }
}

function _openVideoIframe(mainWrap, mainImg, embedSrc, originalUrl, ytId) {
    if (mainImg) mainImg.style.display = 'none';
    const iframe = document.createElement('iframe');
    iframe.className = 'modal-video-embed';
    iframe.setAttribute('title', 'Vídeo do imóvel');
    iframe.allow = 'accelerometer;autoplay;clipboard-write;encrypted-media;gyroscope;picture-in-picture;fullscreen';
    iframe.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:16px;display:block;background:#000;';
    mainWrap.appendChild(iframe);
    iframe.src = embedSrc;
    const handler = e => {
        try {
            const d = JSON.parse(e.data);
            if (d.event === 'onError') showVideoFallback(mainWrap, iframe, originalUrl, ytId);
        } catch { }
    };
    window.addEventListener('message', handler);
    iframe._vfh = handler;
}

function _openGenericIframe(mainWrap, mainImg, embedSrc, title) {
    if (mainImg) mainImg.style.display = 'none';
    const iframe = document.createElement('iframe');
    iframe.className = 'modal-video-embed';
    iframe.setAttribute('title', title || 'Vídeo do imóvel');
    iframe.allow = 'autoplay; fullscreen; picture-in-picture';
    iframe.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:16px;display:block;background:#000;';
    mainWrap.appendChild(iframe);
    iframe.src = embedSrc;
}

function _openVideoNative(mainWrap, mainImg, src) {
    if (mainImg) mainImg.style.display = 'none';
    const spinner = document.createElement('div');
    spinner.className = 'lb-video-spinner';
    spinner.innerHTML = '<div class="lb-spinner-ring"></div>';
    mainWrap.appendChild(spinner);

    const video = document.createElement('video');
    video.className = 'lb-modal-video';
    video.controls = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');
    video.preload = 'metadata';
    video.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain;border-radius:16px;background:#000;';

    video.addEventListener('canplay', () => {
        spinner.remove();
        video.play().catch(() => { });
    }, { once: true });

    video.addEventListener('error', () => {
        spinner.remove();
        video.remove();
        const fb = document.createElement('div');
        fb.className = 'lb-video-ph';
        fb.innerHTML = `
            <div class="lb-play-wrap"><i class="fas fa-film" style="color:#fff;font-size:1.4rem;"></i></div>
            <span class="lb-play-label">Vídeo indisponível neste navegador</span>
            <button type="button" class="cta-secondary" style="padding:.5rem 1.1rem;font-size:.82rem;">Abrir vídeo em nova aba</button>`;
        fb.querySelector('button').onclick = () => window.open(src, '_blank', 'noopener,noreferrer');
        mainWrap.appendChild(fb);
    });

    mainWrap.appendChild(video);
    video.src = src;
}

function showVideoFallback(mainWrap, iframe, src, ytId) {
    if (mainWrap.querySelector('.video-embed-fallback')) return;
    iframe.style.display = 'none';
    const div = document.createElement('div');
    div.className = 'video-embed-fallback';
    div.onclick = () => window.open(src, '_blank', 'noopener,noreferrer');
    const thumb = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : '';
    div.innerHTML = thumb
        ? `<img src="${thumb}" class="vef-thumb" alt=""><div class="vef-play"><i class="fab fa-youtube"></i></div>`
        : `<div class="vef-icon"><i class="fab fa-youtube"></i></div>`;
    mainWrap.appendChild(div);
}

function prevPhoto() {
    const total = currentImovelFotos.length + currentImovelVideos.length;
    if (!total) return;
    currentPhotoIndex = (currentPhotoIndex - 1 + total) % total;
    renderModalPhotos();
}
function nextPhoto() {
    const total = currentImovelFotos.length + currentImovelVideos.length;
    if (!total) return;
    currentPhotoIndex = (currentPhotoIndex + 1) % total;
    renderModalPhotos();
}

// ══════════════════════════════════════════════════════════
//  LIGHTBOX
// ══════════════════════════════════════════════════════════
function openLightbox(fotoIdx) {
    if (!currentImovelFotos.length) return;
    lightboxIndex = Math.max(0, Math.min(fotoIdx, currentImovelFotos.length - 1));
    const lb = safeEl('lightbox-overlay');
    if (!lb) return;
    if (lb.parentElement !== document.body) document.body.appendChild(lb);
    _renderLb();
    lb.classList.add('active');
}
function _renderLb() {
    const lb = safeEl('lightbox-overlay');
    const slot = safeEl('lb-media-slot');
    const ctr = safeEl('lb-counter');
    const src = currentImovelFotos[lightboxIndex] || '';
    if (!src) return;
    let img = safeEl('lb-img');
    if (!img && lb) {
        img = document.createElement('img');
        img.id = 'lb-img';
        img.alt = currentImovel?.titulo ? `Foto ampliada — ${currentImovel.titulo}` : 'Foto ampliada';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        img.dataset.fallbackKind = 'property';
        if (slot) slot.replaceChildren(img);
        else lb.insertBefore(img, lb.firstChild);
    }
    if (img) {
        if (_H().setImgSrcSafely) {
            _H().setImgSrcSafely(img, src, 'property', currentImovel?.bairro || 'Foto em atualização');
        } else {
            delete img.dataset.lbFallbackApplied;
            delete img.dataset.lbRetried;
            img.referrerPolicy = 'no-referrer';
            img.src = src;
        }
        img.onerror = function () {
            if (_H().applyImageFallback) _H().applyImageFallback(this, 'property', currentImovel?.bairro || 'Foto em atualização');
        };
    }
    if (ctr) ctr.textContent = `${lightboxIndex + 1} / ${currentImovelFotos.length}`;
}
function closeLightbox() {
    const lb = safeEl('lightbox-overlay');
    if (lb) lb.classList.remove('active');
    const slot = safeEl('lb-media-slot');
    if (slot) slot.replaceChildren();
    else {
        const img = safeEl('lb-img');
        if (img) img.remove();
    }
}
function lbPrev() { lightboxIndex = (lightboxIndex - 1 + currentImovelFotos.length) % currentImovelFotos.length; _renderLb(); }
function lbNext() { lightboxIndex = (lightboxIndex + 1) % currentImovelFotos.length; _renderLb(); }

// ══════════════════════════════════════════════════════════
//  CONFIG DO SITE (Home)
// ══════════════════════════════════════════════════════════
function loadSiteConfig() {
    const hasHero = !!safeEl('cfg-hero-title');
    if (!hasHero || !db) return;
    db.collection('config').doc('site').get().then(doc => {
        if (!doc.exists) return;
        const cfg = doc.data();
        const foto = safeEl('cfg-foto');
        if (foto && cfg.fotoPerfil) {
            if (_H().setImgSrcSafely) _H().setImgSrcSafely(foto, cfg.fotoPerfil, 'profile', 'LB');
            else foto.src = cfg.fotoPerfil;
        }

        const title = safeEl('cfg-hero-title');
        if (title && cfg.heroTitulo) {
            title.textContent = cfg.heroTitulo.trim();
        }
        const desc = safeEl('cfg-hero-desc');
        if (desc && cfg.heroDesc) desc.textContent = cfg.heroDesc;

        // Atualiza contadores preservando prefixo/sufixo imediatamente (nunca zera para 0)
        [['anos', 'anosExperiencia'], ['imoveis-neg', 'imoveisNegociados']].forEach(([id, key]) => {
            const el = safeEl('cfg-' + id);
            if (!el || !cfg[key]) return;
            // Evita que valor antigo legado (60) sobrescreva o novo padrão (+20)
            if (key === 'imoveisNegociados' && Number(cfg[key]) === 60) return;
            const prefix = el.getAttribute('data-prefix') || '';
            const suffix = el.hasAttribute('data-suffix') ? (el.getAttribute('data-suffix') || '') : '+';
            el.setAttribute('data-target', cfg[key]);
            el.textContent = `${prefix}${cfg[key]}${suffix}`;
        });

        const velD = safeEl('cfg-velocidade-d'); if (velD && cfg.velocidade) velD.textContent = cfg.velocidade;
        const velM = safeEl('cfg-velocidade-m'); if (velM && cfg.velocidade) velM.textContent = cfg.velocidade;

        const depTrack = safeEl('cfg-depoimentos');
        if (depTrack && cfg.depoimentos?.length) {
            let list = cfg.depoimentos;
            if (list.length === 1) list = [list[0], list[0]];
            depTrack.innerHTML = list.map(d => `
                <div class="testimonial-card">
                    <div class="testimonial-quote">"</div>
                    <p class="testimonial-text">${escapeHtml(d.texto || '')}</p>
                    <div class="testimonial-author"><span>${escapeHtml(d.autor || '')}</span><span class="author-location">• ${escapeHtml(d.local || '')}</span></div>
                </div>`).join('');
            const dots = document.querySelector('.carousel-dots');
            if (dots) {
                dots.setAttribute('role', 'tablist');
                dots.setAttribute('aria-label', 'Navegação dos depoimentos');
                dots.innerHTML = list.map((_, i) =>
                    `<button type="button" class="dot${i === 0 ? ' active' : ''}" role="tab" aria-selected="${i === 0 ? 'true' : 'false'}" aria-label="Depoimento ${i + 1}"></button>`
                ).join('');
            }
            if (window._carousel) window._carousel.destroy();
            window._carousel = new TestimonialsCarousel();
        }

        const bairrosTrack = safeEl('cfg-bairros-track');
        if (bairrosTrack && cfg.bairros) {
            let lista = [];
            if (Array.isArray(cfg.bairros)) lista = cfg.bairros.map(b => String(b).trim()).filter(Boolean);
            else if (typeof cfg.bairros === 'string') lista = cfg.bairros.split(',').map(b => b.trim()).filter(Boolean);
            if (lista.length) {
                const sep = _H().SPARKLE_SVG || '•';
                const items = lista.map(b => `<span>${escapeHtml(b)}</span><span class="separator" aria-hidden="true">${sep}</span>`).join('');
                bairrosTrack.innerHTML = items + items;
            }
        }
    }).catch(() => { });
}

// ══════════════════════════════════════════════════════════
//  CARROSSEL DE DEPOIMENTOS
// ══════════════════════════════════════════════════════════
class TestimonialsCarousel {
    constructor() {
        this.idx = 0;
        this.track = document.querySelector('.testimonial-track');
        if (!this.track) return;
        const cards = this.track.querySelectorAll('.testimonial-card');
        if (cards.length === 1) {
            this.track.appendChild(cards[0].cloneNode(true));
        }
        this.total = this.track.querySelectorAll('.testimonial-card').length;
        this.timer = null;
        this.dots = document.querySelectorAll('.dot');
        if (!this.dots.length) return;
        this.bindEvents();
        this.autoPlay();
        this.updateDots();
        this._announceSlide(0);
    }
    _announceSlide(i) {
        const live = document.getElementById('testimonial-live');
        if (!live || !this.track) return;
        const cards = this.track.querySelectorAll('.testimonial-card');
        const c = cards[i];
        if (!c) return;
        const txt = (c.querySelector('.testimonial-text')?.textContent || '').replace(/\s+/g, ' ').trim();
        const who = c.querySelector('.testimonial-author span')?.textContent || '';
        live.textContent = who ? `${txt.slice(0, 220)} — ${who}` : txt.slice(0, 240);
    }
    goto(i) {
        this.idx = i;
        this.track.style.transform = `translateX(-${i * 100}%)`;
        this.updateDots();
        this._announceSlide(i);
    }
    updateDots() {
        this.dots.forEach((d, i) => {
            const on = i === this.idx;
            d.classList.toggle('active', on);
            d.setAttribute('aria-selected', on ? 'true' : 'false');
        });
    }
    autoPlay() {
        if (this.timer || this.total <= 1) return;
        this.timer = setInterval(() => { this.idx = (this.idx + 1) % this.total; this.goto(this.idx); }, 5000);
    }
    stopPlay() { clearInterval(this.timer); this.timer = null; }
    bindEvents() {
        this.dots.forEach((dot, i) => dot.addEventListener('click', () => { this.stopPlay(); this.goto(i); this.autoPlay(); }));
        const prevBtn = document.getElementById('dep-prev-btn');
        const nextBtn = document.getElementById('dep-next-btn');
        if (prevBtn) prevBtn.onclick = () => { this.stopPlay(); this.goto((this.idx - 1 + this.total) % this.total); this.autoPlay(); };
        if (nextBtn) nextBtn.onclick = () => { this.stopPlay(); this.goto((this.idx + 1) % this.total); this.autoPlay(); };
        const c = document.querySelector('.testimonials-carousel');
        if (c) {
            c.addEventListener('mouseenter', () => this.stopPlay());
            c.addEventListener('mouseleave', () => this.autoPlay());
            c.addEventListener('focusin', () => this.stopPlay());
            c.addEventListener('focusout', () => this.autoPlay());
            let tx = 0;
            c.addEventListener('touchstart', e => { tx = e.changedTouches[0].screenX; this.stopPlay(); }, { passive: true });
            c.addEventListener('touchend', e => {
                const dx = tx - e.changedTouches[0].screenX;
                if (Math.abs(dx) > 50) this.goto(dx > 0 ? (this.idx + 1) % this.total : (this.idx - 1 + this.total) % this.total);
                this.autoPlay();
            }, { passive: true });
        }
    }
    destroy() { this.stopPlay(); }
}

// ══════════════════════════════════════════════════════════
//  SETUP MENU MOBILE
// ══════════════════════════════════════════════════════════
function setupMobileMenu() {
    const toggle = document.querySelector('.menu-toggle');
    const ul = document.querySelector('nav ul');
    if (!toggle || !ul || toggle.dataset.lbBound === '1') return;
    toggle.dataset.lbBound = '1';

    const isMobileViewport = () => window.matchMedia('(max-width: 900px), (hover: none) and (pointer: coarse)').matches;
    const closeMenu = () => {
        toggle.classList.remove('active');
        ul.classList.remove('active');
        toggle.querySelectorAll('span').forEach(s => { s.style.transform = ''; s.style.opacity = ''; });
        toggle.setAttribute('aria-expanded', 'false');
    };
    const openClose = () => {
        if (!isMobileViewport()) return;
        toggle.classList.toggle('active');
        ul.classList.toggle('active');
        toggle.setAttribute('aria-expanded', toggle.classList.contains('active') ? 'true' : 'false');
        const spans = toggle.querySelectorAll('span');
        if (toggle.classList.contains('active')) {
            spans[0].style.transform = 'rotate(45deg) translate(6px, 6px)';
            spans[1].style.opacity = '0';
            spans[2].style.transform = 'rotate(-45deg) translate(6px, -6px)';
        } else {
            spans.forEach(s => { s.style.transform = ''; s.style.opacity = ''; });
        }
    };
    toggle.addEventListener('click', openClose);
    ul.querySelectorAll('a').forEach(a => a.addEventListener('click', closeMenu));
    window.addEventListener('resize', () => { if (!isMobileViewport()) closeMenu(); }, { passive: true });
    document.addEventListener('click', (e) => {
        if (!isMobileViewport() || !ul.classList.contains('active')) return;
        if (toggle.contains(e.target) || ul.contains(e.target)) return;
        closeMenu();
    });
}

// ══════════════════════════════════════════════════════════
//  CONTADORES HERO RÁPIDOS (sufixos visíveis desde o início)
// ══════════════════════════════════════════════════════════
function setupCounters() {
    const els = document.querySelectorAll('.trust-number[data-target]');
    if (!els.length) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    els.forEach(el => {
        const target = parseInt(el.getAttribute('data-target'), 10);
        if (isNaN(target)) return;
        const prefix = el.getAttribute('data-prefix') || '';
        const suffix = el.hasAttribute('data-suffix') ? (el.getAttribute('data-suffix') || '') : '+';
        if (reducedMotion) {
            el.textContent = `${prefix}${target}${suffix}`;
            return;
        }
        const startVal = Math.max(1, Math.floor(target * 0.65));
        const duration = 360;
        const startTime = performance.now();
        el.textContent = `${prefix}${startVal}${suffix}`;

        const tick = (now) => {
            const progress = Math.min(1, (now - startTime) / duration);
            const eased = 1 - Math.pow(1 - progress, 3);
            const val = Math.round(startVal + (target - startVal) * eased);
            el.textContent = `${prefix}${val}${suffix}`;
            if (progress < 1) requestAnimationFrame(tick);
            else el.textContent = `${prefix}${target}${suffix}`;
        };
        requestAnimationFrame(tick);
    });
}

// ══════════════════════════════════════════════════════════
//  SCROLL TO TOP
// ══════════════════════════════════════════════════════════
function setupScrollToTop() {
    const btn = safeEl('scroll-top-btn');
    if (!btn) return;
    window.addEventListener('scroll', () => btn.classList.toggle('visible', window.scrollY > 360), { passive: true });
}

// ══════════════════════════════════════════════════════════
//  SCHEMA ORG
// ══════════════════════════════════════════════════════════
function injectSchemaOrg(imo) {
    const ex = safeEl('schema-imovel'); if (ex) ex.remove();
    const s = document.createElement('script');
    s.type = 'application/ld+json'; s.id = 'schema-imovel';
    const priceNum = formatPropertyPrice(imo).numericPrice;
    s.textContent = JSON.stringify({
        '@context': 'https://schema.org',
        '@type': 'RealEstateListing',
        name: imo.titulo,
        description: imo.descricao || imo.legenda || '',
        image: imo.imagem,
        offers: {
            '@type': 'Offer',
            price: priceNum || undefined,
            priceCurrency: 'BRL',
            availability: (imo.status === 'vendido' || imo.status === 'alugado')
                ? 'https://schema.org/SoldOut'
                : 'https://schema.org/InStock',
        },
        address: { '@type': 'PostalAddress', addressLocality: imo.bairro, addressRegion: 'RJ', addressCountry: 'BR' },
        numberOfRooms: imo.quartos || undefined,
        floorSize: imo.area ? { '@type': 'QuantitativeValue', value: imo.area, unitCode: 'MTK' } : undefined,
    });
    document.head.appendChild(s);
}

// ══════════════════════════════════════════════════════════
//  BANNER PROMOCIONAL DINÂMICO (capitalização padronizada)
// ══════════════════════════════════════════════════════════
function loadPromoBanner() {
    const container = safeEl('promo-banner-container');
    if (!container || !db) return;
    db.collection('config').doc('banner').get().then(doc => {
        if (!doc.exists) return;
        const cfg = doc.data();
        if (!cfg.ativo) return;
        const rawImg = String(cfg.imagemUrl || '').trim();
        const img = /^https:\/\//i.test(rawImg) ? rawImg.replace(/'/g, '') : '';
        const rawTitulo = cfg.titulo || '';
        const titulo = _H().normalizeBannerTitle ? _H().normalizeBannerTitle(rawTitulo) : rawTitulo;
        const sub = cfg.subtitulo || '';
        const btnTexto = cfg.btnTexto || '';
        let btnLink = String(cfg.btnLink || '').trim();
        if (btnLink && !/^https?:\/\//i.test(btnLink) && !/^[a-z0-9_.-]+\.html/i.test(btnLink) && !btnLink.startsWith('/')) btnLink = '#';
        if (!img && !titulo) return;

        container.innerHTML = `
            <div class="promo-banner" style="background:${img ? `linear-gradient(135deg,rgba(10,15,30,.78),rgba(10,15,30,.48)),url('${img}') center/cover no-repeat` : 'linear-gradient(135deg,#1a1f35,#0f1420)'};">
                <div class="promo-banner-content">
                    ${titulo ? `<p class="promo-banner-title">${escapeHtml(titulo)}</p>` : ''}
                    ${sub ? `<p class="promo-banner-subtitle">${escapeHtml(sub)}</p>` : ''}
                    ${btnTexto ? `<a href="${escapeHtml(btnLink || '#')}" class="promo-banner-cta">${escapeHtml(btnTexto)} <i class="fas fa-arrow-right" aria-hidden="true"></i></a>` : ''}
                </div>
                <button type="button" class="promo-banner-close" onclick="this.closest('.promo-banner').style.display='none'" aria-label="Fechar banner">
                    <i class="fas fa-times" aria-hidden="true"></i>
                </button>
            </div>
        `;
    }).catch(() => { });
}

// ══════════════════════════════════════════════════════════
//  INIT
// ══════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', () => {
    if (window.LBUIComponents) {
        window.LBUIComponents.renderSharedHeader();
        window.LBUIComponents.renderSharedFooter();
        window.LBUIComponents.initDynamicConfigBindings();
    }

    loadSiteConfig();
    loadPromoBanner();
    loadHomeFeatured();
    if (document.querySelector('.testimonials-carousel')) window._carousel = new TestimonialsCarousel();
    setupMobileMenu();
    setupCounters();
    setupScrollToTop();

    // Injeta estilos do player de vídeo inline
    if (!document.getElementById('_lb-modal-video-styles')) {
        const s = document.createElement('style');
        s.id = '_lb-modal-video-styles';
        s.textContent = `
            @keyframes _lbSpin { to { transform: rotate(360deg); } }
            .lb-video-ph {
                position:absolute;inset:0;
                display:flex;flex-direction:column;align-items:center;justify-content:center;
                gap:.9rem;background:linear-gradient(135deg,#090e18,#111827);
                border-radius:16px;cursor:pointer;user-select:none;
            }
            .lb-play-wrap {
                width:72px;height:72px;border-radius:50%;
                background:rgba(59,130,246,.2);border:2px solid rgba(59,130,246,.5);
                display:flex;align-items:center;justify-content:center;
                transition:transform .2s,background .2s,border-color .2s;
            }
            .lb-video-ph:hover .lb-play-wrap {
                transform:scale(1.08);background:rgba(59,130,246,.36);border-color:rgba(59,130,246,.85);
            }
            .lb-play-label { color:rgba(255,255,255,.72);font-size:.82rem;letter-spacing:.03em;position:relative;z-index:1; }
            video.lb-modal-video { display:block;background:#000; }
            .lb-video-spinner {
                position:absolute;inset:0;display:flex;align-items:center;justify-content:center;
                background:rgba(0,0,0,.55);border-radius:16px;z-index:2;pointer-events:none;
            }
            .lb-spinner-ring {
                width:36px;height:36px;border-radius:50%;
                border:3px solid rgba(255,255,255,.15);border-top-color:#3b82f6;
                animation:_lbSpin .7s linear infinite;
            }
        `;
        document.head.appendChild(s);
    }

    // Página de imóveis
    if (safeEl('gallery')) {
        carregarImoveis();

        ['quartos', 'preco', 'tipo', 'ordenar'].forEach(id => {
            safeEl(id)?.addEventListener('change', () => {
                if (id === 'tipo') {
                    const v = safeEl('tipo')?.value || '';
                    filtroState.tipo = v === 'Terreno' ? 'Terreno' : null;
                    syncRegionUI();
                }
                aplicarFiltros();
            });
        });

        safeEl('mostrar-vendidos')?.addEventListener('change', () => {
            atualizarContadoresRegiao();
            popularChipsBairros();
            aplicarFiltros();
        });

        let _bT;
        safeEl('busca-texto-top')?.addEventListener('input', () => {
            clearTimeout(_bT);
            _bT = setTimeout(aplicarFiltros, 200);
        });

        // URL params (?imovel= ou ?id= para retrocompatibilidade)
        const params = new URLSearchParams(window.location.search);
        if (params.get('bairro')) {
            filtroState.bairro = params.get('bairro');
            for (const [r, l] of Object.entries(REGIOES)) {
                if (l.includes(filtroState.bairro)) filtroState.region = r;
            }
            syncRegionUI();
        }
        if (params.get('region')) {
            filtroState.region = params.get('region');
            syncRegionUI();
        }
        ['quartos', 'preco', 'tipo'].forEach(k => {
            const v = params.get(k);
            if (v) {
                const el = safeEl(k);
                if (el) el.value = v;
                if (k === 'tipo' && v === 'Terreno') filtroState.tipo = 'Terreno';
            }
        });

        // Preferências vindas do Quiz
        try {
            const rawQ = sessionStorage.getItem('_lb_quiz_prefs');
            if (rawQ) {
                const q = JSON.parse(rawQ);
                sessionStorage.removeItem('_lb_quiz_prefs');
                if (q.region) filtroState.region = q.region;
                if (q.bairro) filtroState.bairro = q.bairro;
                if (q.tipo === 'Terreno') filtroState.tipo = 'Terreno';
                if (q.quartos) { const el = safeEl('quartos'); if (el) el.value = q.quartos; }
                if (q.preco) { const el = safeEl('preco'); if (el) el.value = q.preco; }
                if (q.tipo) { const el = safeEl('tipo'); if (el) el.value = q.tipo; }
                if (q.busca) { const el = safeEl('busca-texto-top'); if (el) el.value = q.busca; }
                syncRegionUI();
            }
        } catch { }

        const imovelId = params.get('imovel') || params.get('id');
        if (imovelId) {
            const waitAndOpen = () => {
                if (imoveisCarregados) setTimeout(() => openModal(imovelId), 150);
                else setTimeout(waitAndOpen, 150);
            };
            waitAndOpen();
        }
    }

    // Modal interações
    const modal = safeEl('imovel-modal');
    if (modal) {
        modal.addEventListener('click', e => { if (e.target === modal) closeModal(); });

        const mwrap = document.querySelector('.modal-main-photo-wrap');
        if (mwrap) {
            let _mx = 0, _my = 0;
            mwrap.addEventListener('touchstart', e => { _mx = e.changedTouches[0].screenX; _my = e.changedTouches[0].screenY; }, { passive: true });
            mwrap.addEventListener('touchend', e => {
                const dx = _mx - e.changedTouches[0].screenX;
                const dy = Math.abs(_my - e.changedTouches[0].screenY);
                if (Math.abs(dx) > 40 && dy < 60) dx > 0 ? nextPhoto() : prevPhoto();
            }, { passive: true });
        }
    }

    // Lightbox clique fora
    const lb = safeEl('lightbox-overlay');
    if (lb) lb.addEventListener('click', e => { if (e.target === lb) closeLightbox(); });

    // Teclado global (ESC e setas)
    document.addEventListener('keydown', e => {
        const lbEl = safeEl('lightbox-overlay');
        if (lbEl?.classList.contains('active')) {
            if (e.key === 'Escape') closeLightbox();
            if (e.key === 'ArrowLeft') lbPrev();
            if (e.key === 'ArrowRight') lbNext();
            return;
        }
        const m = safeEl('imovel-modal');
        if (!m?.classList.contains('active')) return;
        if (e.key === 'Escape') closeModal();
        if (e.key === 'ArrowLeft') prevPhoto();
        if (e.key === 'ArrowRight') nextPhoto();
    });

    document.addEventListener('visibilitychange', () => {
        document.body.classList.toggle('page-hidden', document.hidden);
    });
});

// ── Expor funções globais ──
window.openModal = openModal;
window.closeModal = closeModal;
window.prevPhoto = prevPhoto;
window.nextPhoto = nextPhoto;
window.toggleFavorito = toggleFavorito;
window.openLightbox = openLightbox;
window.closeLightbox = closeLightbox;
window.lbPrev = lbPrev;
window.lbNext = lbNext;
window.aplicarFiltros = aplicarFiltros;
window.limparFiltros = limparFiltros;
window.toggleRegion = toggleRegion;
window.toggleTipo = toggleTipo;
window.selectBairroChip = selectBairroChip;
window.selectBairro = selectBairro;
window.showToast = showToast;
window.showNotification = showNotification;
window.getFavoritos = getFavoritos;
window.isFavorito = isFavorito;
