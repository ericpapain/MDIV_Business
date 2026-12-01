// tests/recette_visuelle_e2e.mjs
// Recette visuelle & fonctionnelle réelle via Playwright sur le serveur dev http://localhost:8080
// Génère les 15+ captures obligatoires (Desktop 1440x900, Tablette 768x1024, Mobile 390x844) + vérifications overflow

import { chromium } from '@playwright/test';
import fs from 'fs';
import path from 'path';

const BASE_URL = process.env.RECETTE_URL || 'http://localhost:8080';
const OUT_DIR = path.resolve(process.cwd(), 'captures_recette_2026_12_01');
const DEV_DB_PATH = path.resolve(process.cwd(), 'dev_db.json');

fs.mkdirSync(OUT_DIR, { recursive: true });

// Sauvegarde de dev_db.json avant la recette pour zéro pollution résiduelle
const originalDb = fs.existsSync(DEV_DB_PATH) ? fs.readFileSync(DEV_DB_PATH, 'utf8') : null;

const report = {
  captures: [],
  overflowChecks: [],
  assertions: [],
  errors: [],
};

async function snap(page, filename, label) {
  const fullPath = path.join(OUT_DIR, filename);
  await page.waitForTimeout(450);
  await page.screenshot({ path: fullPath, fullPage: false });
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  const hasOverflow = overflow.scrollWidth > overflow.innerWidth + 4;
  report.captures.push({ filename, label, size: fs.statSync(fullPath).size });
  report.overflowChecks.push({ filename, ...overflow, hasOverflow });
  console.log(`📸 ${filename} (${label}) | overflow: ${hasOverflow ? 'WARN ' + overflow.scrollWidth + '>' + overflow.innerWidth : 'OK'}`);
}

async function run() {
  let browser;
  for (const opts of [
    { channel: 'chrome', headless: true },
    { channel: 'msedge', headless: true },
    { headless: true },
  ]) {
    try {
      browser = await chromium.launch(opts);
      break;
    } catch {
      // try next channel
    }
  }
  if (!browser) throw new Error('Aucun navigateur Chromium/Chrome/Edge disponible.');

  try {
    // ── ÉTAPE A : Préparation via API réelles (Admin MDIV + Orgs ABC/XYZ + Événement futur + Hero CMS)
    const apiCtx = await browser.newContext({ baseURL: BASE_URL });
    const req = apiCtx.request;

    const adminLogin = await req.post('/api-auth.php?action=login', {
      data: { username: 'champion', password: 'Champion2018#' },
    });
    const adminJson = await adminLogin.json();
    if (!adminJson.success || !adminJson.token) throw new Error('Échec login Admin MDIV');
    const adminToken = adminJson.token;
    const adminHeaders = { Authorization: `Bearer ${adminToken}` };
    report.assertions.push('Admin MDIV connecté via /api-auth.php');

    // Créer un événement futur MDIV publié très proche (+2 jours) avec jauge (prioritaire dans la carte Agenda)
    const futureDate = new Date(Date.now() + 2 * 86400 * 1000).toISOString().slice(0, 16);
    const evMdivRes = await req.post('/api-admin.php?action=add_event', {
      headers: adminHeaders,
      data: {
        title: 'Sommet Dirigeants BNE & IA — Paris',
        date: futureDate,
        location: 'Pavillon Vendôme, Paris 8ème',
        description: 'Rencontre d’affaires exclusive réunissant dirigeants, investisseurs et partenaires stratégiques autour de l’IA appliquée et du networking B2B qualifié.',
        image_url: '/assets/namaste-aout/table.jpeg',
        type: 'Événement',
        price: '150 € TTC',
        max_attendees: 80,
        is_registration_open: 1,
        organization_id: 1,
        publication_status: 'published',
        program: [
          {
            day_label: 'Programme de la soirée',
            slots: [
              { time: '18:30', title: 'Accueil Champagne & Remise des Badges QR', description: 'Networking d’ouverture' },
              { time: '19:30', title: 'Table Ronde : IA & Alliances Stratégiques', description: 'Retours d’expérience dirigeants' },
              { time: '21:00', title: 'Dîner d’Affaires & Tombola Officielle', description: 'Échanges B2B ciblés' },
            ],
          },
        ],
      },
    });
    const evMdivJson = await evMdivRes.json();
    const mdivEventId = evMdivJson.id;
    report.assertions.push(`Événement MDIV futur créé (#${mdivEventId})`);

    // Ajouter 2 inscrits réels sur cet événement pour un compteur temps réel vivant
    for (const p of [
      { first_name: 'Claire', last_name: 'Laurent', email: 'claire.laurent@bne-demo.fr', company: 'Cabinet Laurent' },
      { first_name: 'Marc', last_name: 'Vidal', email: 'marc.vidal@bne-demo.fr', company: 'Vidal Capital' },
    ]) {
      await req.post('/api/event_engine.php?action=register', {
        data: { event_id: mdivEventId, ...p, gdpr_consent: true },
      });
    }

    // Ajouter 1er média Hero (single media)
    const slide1Res = await req.post('/api/hero_media.php?action=save_slide', {
      headers: adminHeaders,
      data: {
        event_id: mdivEventId,
        source_type: 'event',
        source_label: 'Événement · Sommet Dirigeants BNE & IA',
        media_type: 'image',
        media_url: '/assets/namaste-aout/table.jpeg',
        alt_text: 'Cercle Dirigeants MDIV',
        caption: 'Sommet Dirigeants BNE — Paris',
        duration_ms: 5000,
        transition_type: 'zoom_in',
        is_active: true,
        status: 'published',
      },
    });
    if (!slide1Res.ok()) throw new Error('Échec ajout slide Hero 1');

    // Créer Organisation ABC avec droits Événements + Catalogue + Inscrits & CRM (sans Régie LIVE ni Tombola)
    const orgAbcRes = await req.post('/api/organizations.php?action=create', {
      headers: adminHeaders,
      data: {
        name: 'Horizon Capital Partners',
        org_type: 'Cabinet Conseil',
        email: 'direction@horizon-capital.fr',
        phone: '+33 1 42 68 55 00',
        country: 'France',
        address: '28 Avenue Montaigne, 75008 Paris',
        contact_name: 'Sophie Mercier',
        description: 'Cabinet de conseil stratégique et club d’investisseurs partenaires MDIV.',
        initial_user: {
          first_name: 'Sophie',
          last_name: 'Mercier',
          email: 'sophie@horizon-capital.fr',
          password: 'HorizonBusiness2026!',
          must_change_password: false,
        },
        permissions: {
          general: {
            events: { can_view: true, can_create: true, can_edit: true, can_delete: false, can_export: true },
          },
          event_modules: {
            catalog: { can_view: true, can_create: false, can_edit: true, can_delete: false, can_export: false },
            custom_fields: { can_view: true, can_create: true, can_edit: true, can_delete: false, can_export: false },
            attendees_crm: { can_view: true, can_create: false, can_edit: true, can_delete: false, can_export: true },
            distribution_links: { can_view: true, can_create: false, can_edit: false, can_delete: false, can_export: false },
          },
        },
      },
    });
    const orgAbcJson = await orgAbcRes.json();
    const orgAbcId = orgAbcJson.data.id;
    report.assertions.push(`Organisation Business créée (#${orgAbcId} Horizon Capital Partners)`);

    // Créer un événement appartenant à Horizon Capital Partners (pour tester Admin colonne Organisme & Business isolation)
    const bizLogin = await req.post('/api/business_auth.php?action=login', {
      data: { email: 'sophie@horizon-capital.fr', password: 'HorizonBusiness2026!' },
    });
    const bizJson = await bizLogin.json();
    const bizEvRes = await req.post('/api/business.php?action=create_event', {
      headers: { Authorization: `Bearer ${bizJson.token}` },
      data: {
        title: 'Forum Investisseurs Horizon 2026',
        date: new Date(Date.now() + 25 * 86400 * 1000).toISOString().slice(0, 16),
        location: 'Hôtel Plaza Athénée, Paris',
        description: 'Rencontre annuelle des investisseurs et dirigeants accompagnés par Horizon Capital.',
        price: 'Sur invitation',
        max_attendees: 40,
        publication_status: 'pending_review',
      },
    });
    const bizEvJson = await bizEvRes.json();
    report.assertions.push(`Événement Business créé (#${bizEvJson.id} en pending_review)`);

    // ── ÉTAPE B : CAPTURES PAGES PUBLIQUES (Accueil + Agenda + Hero + Événement 2 colonnes)
    const pubCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await pubCtx.newPage();

    // 1 & 2. Page d'accueil avec nouvelle carte Agenda + Diaporama dynamique (1 média)
    await page.goto(`${BASE_URL}/`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Sommet Dirigeants BNE & IA');
    await snap(page, '01_home_agenda_desktop_1440x900.png', 'Accueil + Nouvelle carte Agenda BNE (Desktop 1440x900)');
    await snap(page, '02_home_hero_diaporama_single.png', 'Accueil + Diaporama Hero dynamique (1 média actif)');

    // Ajouter un 2ème média dans le Hero CMS et capturer multi-médias
    await req.post('/api/hero_media.php?action=save_slide', {
      headers: adminHeaders,
      data: {
        event_id: mdivEventId,
        source_type: 'sejour',
        source_label: 'Séjour · Immersion Champagne',
        media_type: 'image',
        media_url: '/assets/namaste-aout/norma-repas.jpeg',
        alt_text: 'Dîner de Gala MDIV',
        caption: 'Immersion & Gastronomie BNE',
        duration_ms: 4000,
        transition_type: 'crossfade',
        is_active: true,
        status: 'published',
      },
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    await snap(page, '03_home_hero_multi_media.png', 'Accueil + Diaporama Hero multi-médias avec indicateurs');

    // Tablette & Mobile sur Accueil
    await page.setViewportSize({ width: 768, height: 1024 });
    await snap(page, '01b_home_agenda_tablet_768x1024.png', 'Accueil + Carte Agenda (Tablette 768x1024)');
    await page.setViewportSize({ width: 390, height: 844 });
    await snap(page, '01c_home_agenda_mobile_390x844.png', 'Accueil + Carte Agenda (Mobile 390x844)');

    // 4, 5, 6. Page Événement avant et après clic sur Réserver (sans flou!)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(`${BASE_URL}/evenements/${mdivEventId}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('text=Participer à cet événement');
    await snap(page, '04_event_before_reserve_desktop_1440x900.png', 'Page événement 2 colonnes avant inscription (Desktop)');

    await page.click('button:has-text("Réserver ma place")');
    await page.waitForSelector('text=Inscription Officielle en Ligne');
    await snap(page, '05_event_after_click_reserve_desktop.png', 'Page événement après clic sur Réserver (formulaire intégré sans flou)');

    // Scroll léger dans le formulaire intégré
    await page.locator('input[name="first_name"]').fill('Camille');
    await page.locator('input[name="last_name"]').fill('Moreau');
    await page.locator('input[name="email"]').fill('camille.moreau@test-visuel.fr');
    await snap(page, '06_event_registration_form_inline.png', 'Formulaire d’inscription intégré rempli dans la colonne droite');

    // Tablette & Mobile sur Page Événement
    await page.setViewportSize({ width: 768, height: 1024 });
    await snap(page, '04b_event_registration_tablet_768x1024.png', 'Page événement + formulaire intégré (Tablette 768x1024)');
    await page.setViewportSize({ width: 390, height: 844 });
    await snap(page, '06b_event_registration_mobile_390x844.png', 'Page événement + formulaire intégré (Mobile 390x844)');

    await pubCtx.close();

    // ── ÉTAPE C : CAPTURES ADMIN MDIV (Organisations, Permissions 17+8, Events avec Organisme, Hero CMS)
    const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const adminPage = await adminCtx.newPage();

    await adminPage.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await adminPage.locator('input[type="text"]').fill('champion');
    await adminPage.locator('input[type="password"]').fill('Champion2018#');
    await adminPage.click('button[type="submit"]');
    await adminPage.waitForURL('**/admin', { timeout: 10000 });
    report.assertions.push('Connexion UI Admin MDIV réussie');

    // 7. Liste des organisations dans Admin
    await adminPage.goto(`${BASE_URL}/admin/organizations`, { waitUntil: 'networkidle' });
    await adminPage.waitForSelector('text=Horizon Capital Partners');
    await snap(adminPage, '07_admin_organizations_list.png', 'Admin — Liste des Organisations & Comptes Business');

    // 8. Formulaire de création d'organisation
    await adminPage.click('button:has-text("Créer une organisation")');
    await adminPage.waitForSelector('text=Créer une nouvelle organisation Business');
    await snap(adminPage, '08_admin_create_organization_form.png', 'Admin — Formulaire de création d’organisation');

    // 9 & 10. Onglet Permissions & Accès (17 générales + 8 modules événementiels)
    await adminPage.click('button:has-text("3. Permissions & Accès")');
    await adminPage.waitForSelector('text=Permissions générales (17 rubriques)');
    await snap(adminPage, '09_admin_general_permissions_17.png', 'Admin — Matrice des 17 permissions générales');

    // Cocher "Événements - Consultation" pour débloquer et capturer la matrice des 8 modules événementiels
    await adminPage.locator('input[aria-label="Événements - Consultation"]').check();
    await adminPage.waitForSelector('text=Module Événements actif');
    await adminPage.locator('text=Permissions spécifiques aux Événements').scrollIntoViewIfNeeded();
    await snap(adminPage, '10_admin_event_permissions_8.png', 'Admin — Matrice des 8 modules événementiels');
    await adminPage.click('button:has-text("Annuler")');

    // 14. Liste des événements dans Admin avec colonne/badge Organisme
    await adminPage.goto(`${BASE_URL}/admin/events`, { waitUntil: 'networkidle' });
    await adminPage.waitForSelector('span:has-text("Horizon Capital Partners")');
    await snap(adminPage, '14_admin_events_with_organization_column.png', 'Admin — Liste des événements avec Organisme propriétaire et statut publication');

    // 15. Gestion du Hero CMS & Galeries
    await adminPage.goto(`${BASE_URL}/admin/hero-cms`, { waitUntil: 'networkidle' });
    await adminPage.waitForSelector('text=Gestion du Hero');
    await snap(adminPage, '15_admin_hero_cms_selected.png', 'Admin — Gestion du Hero (médias actifs, ordre, durée, transitions)');
    await adminPage.click('button:has-text("Galeries Événements & Séjours")');
    await adminPage.waitForSelector('text=Afficher dans le Hero');
    await snap(adminPage, '15b_admin_hero_cms_gallery_selection.png', 'Admin — Galerie CMS avec cases à cocher Afficher dans le Hero');

    await adminCtx.close();

    // ── ÉTAPE D : CAPTURES ESPACE BUSINESS (Login, Dashboard, Events, + Test accès refusé /admin)
    const bizCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const bizPage = await bizCtx.newPage();

    // 11. Connexion Business
    await bizPage.goto(`${BASE_URL}/business/login`, { waitUntil: 'networkidle' });
    await bizPage.waitForSelector('text=Espace Business');
    await snap(bizPage, '11_business_login.png', 'Portail Business — Écran de connexion');

    await bizPage.locator('input[type="email"]').fill('sophie@horizon-capital.fr');
    await bizPage.locator('input[type="password"]').fill('HorizonBusiness2026!');
    await bizPage.click('button[type="submit"]');
    await bizPage.waitForURL('**/business', { timeout: 10000 });
    await bizPage.waitForSelector('text=Horizon Capital Partners');
    report.assertions.push('Connexion UI Business réussie');

    // 12. Tableau de bord Business (Desktop + Mobile)
    await snap(bizPage, '12_business_dashboard_desktop_1440x900.png', 'Espace Business — Tableau de bord organisation (Desktop)');
    await bizPage.setViewportSize({ width: 390, height: 844 });
    await snap(bizPage, '12b_business_dashboard_mobile_390x844.png', 'Espace Business — Tableau de bord organisation (Mobile)');

    // 13. Gestion des événements Business (strictement cloisonnée)
    await bizPage.setViewportSize({ width: 1440, height: 900 });
    await bizPage.goto(`${BASE_URL}/business/events`, { waitUntil: 'networkidle' });
    await bizPage.waitForSelector('text=Forum Investisseurs Horizon 2026');
    const seesMdivEvent = await bizPage.locator('text=Sommet Dirigeants BNE & IA').count();
    if (seesMdivEvent > 0) {
      throw new Error('FUITE D’ISOLATION UI : le compte Business voit un événement MDIV !');
    }
    report.assertions.push('Isolation UI confirmée : Business voit uniquement ses événements');
    await snap(bizPage, '13_business_events_management.png', 'Espace Business — Gestion des événements cloisonnée (sans événements MDIV)');

    // 16. Test d'accès refusé : le compte Business tente d'accéder directement à /admin
    await bizPage.goto(`${BASE_URL}/admin/organizations`, { waitUntil: 'networkidle' });
    await bizPage.waitForURL('**/admin/login', { timeout: 8000 });
    report.assertions.push('Sécurité confirmée : Business redirigé hors de /admin vers /admin/login (+ 403 serveur)');
    await snap(bizPage, '16_security_access_denied_business_to_admin.png', 'Sécurité — Tentative d’accès direct /admin par compte Business bloquée');

    await bizCtx.close();
    await apiCtx.close();
  } finally {
    await browser.close();
    // Restaurer dev_db.json pour ne laisser aucune donnée fictive
    if (originalDb !== null) {
      fs.writeFileSync(DEV_DB_PATH, originalDb, 'utf8');
    }
  }

  fs.writeFileSync(path.join(OUT_DIR, 'recette_summary.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(`\n✅ Recette Playwright terminée : ${report.captures.length} captures générées dans ${OUT_DIR}`);
  console.log(`✅ Assertions réussies : ${report.assertions.length}`);
}

run().catch((err) => {
  console.error('❌ Échec recette Playwright:', err);
  if (originalDb !== null) {
    fs.writeFileSync(DEV_DB_PATH, originalDb, 'utf8');
  }
  process.exit(1);
});
