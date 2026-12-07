import { test, expect } from "@playwright/test";
import { Jimp } from "jimp";

const ALPHA_HEADERS = {
  Authorization: "Bearer token_usr_alpha_owner",
  "x-tenant-override": "agency-a",
  "Content-Type": "application/json",
};

const BETA_HEADERS = {
  Authorization: "Bearer token_usr_beta_owner",
  "x-tenant-override": "agency-b",
  "Content-Type": "application/json",
};

const SUPER_ADMIN_HEADERS = {
  Authorization: "Bearer mock_usr_super_admin",
  "Content-Type": "application/json",
};

async function createSamplePortraitPngDataUrl(): Promise<string> {
  const img = new Jimp({ width: 800, height: 1200, color: 0x1e3a5fff });
  const buf = await img.getBuffer("image/png");
  return `data:image/png;base64,${buf.toString("base64")}`;
}

test.describe.serial("Critical-Path E2E Flows & Production Observability", () => {
  let createdLeadId = "";
  let createdCerereId = "";
  let uploadedPhotoUrl = "";
  let signingToken = "";

  test("1. Login screen renders cleanly with zero runtime errors and guards CRM APIs", async ({
    page,
    request,
  }) => {
    const pageErrors: string[] = [];
    const server5xx: string[] = [];

    page.on("pageerror", (err) => pageErrors.push(err.message));
    page.on("response", (res) => {
      if (res.status() >= 500) server5xx.push(`${res.status()} ${res.url()}`);
    });

    await page.goto("/", { waitUntil: "domcontentloaded" });

    // Unauthenticated login screen should expose Google sign-in button with zero crashes
    const loginButton = page.locator("button").first();
    await expect(loginButton).toBeVisible({ timeout: 15_000 });
    expect(pageErrors).toEqual([]);
    expect(server5xx).toEqual([]);

    // Unauthenticated API access must be strictly blocked (401)
    const unauthLeads = await request.get("/api/crm/leads");
    expect(unauthLeads.status()).toBe(401);
  });

  test("2. Lead creation persists canonically, projects to slim leads_summary, and isolates tenants", async ({
    request,
  }) => {
    const createRes = await request.post("/api/crm/leads", {
      headers: ALPHA_HEADERS,
      data: {
        id: "P99001",
        itemType: "proprietate",
        title: "Apartament 3 camere Herastrau E2E",
        price: "245.000 €",
        zone: "Herăstrău",
        transactionType: "Vanzare",
        categoria: "Apartamente",
        status: "Activ",
        ownerName: "Ion Secret Proprietar",
        ownerPhone: "0722999888",
        ownerEmail: "secret.owner@example.com",
        privateNotes: "CONFIDENTIAL_COMMISSION_3PCT",
        description: "Apartament decomandat luminos lângă parc.",
      },
    });
    expect(createRes.status()).toBe(201);
    const createdJson = await createRes.json();
    expect(createdJson.success).toBe(true);
    createdLeadId = createdJson.data.id;
    expect(createdLeadId).toBe("P99001");

    // Verify canonical read
    const readRes = await request.get(`/api/crm/leads/${createdLeadId}`, {
      headers: ALPHA_HEADERS,
    });
    expect(readRes.status()).toBe(200);
    const readJson = await readRes.json();
    expect(readJson.data.title).toBe("Apartament 3 camere Herastrau E2E");

    // Verify slim leads_summary projection includes the created record
    const summaryRes = await request.get(`/api/crm/leads_summary/${createdLeadId}`, {
      headers: ALPHA_HEADERS,
    });
    expect(summaryRes.status()).toBe(200);
    const summaryJson = await summaryRes.json();
    expect(summaryJson.data.id).toBe(createdLeadId);

    // Cross-tenant isolation: Agency B must NOT read Agency A's lead
    const crossTenantRes = await request.get(`/api/crm/leads/${createdLeadId}`, {
      headers: BETA_HEADERS,
    });
    expect([403, 404]).toContain(crossTenantRes.status());
  });

  test("3. Lead conversion to Cerere (client request) allocates ID and links cleanly", async ({
    request,
  }) => {
    const idRes = await request.post("/api/crm/counters/next-id", {
      headers: ALPHA_HEADERS,
      data: { type: "cerere_buy" },
    });
    expect(idRes.status()).toBe(200);
    const idJson = await idRes.json();
    const allocatedId = idJson.data?.nextId || idJson.data?.id;
    expect(typeof allocatedId).toBe("string");
    expect(allocatedId).toMatch(/^SR\d+$/);

    const cerereRes = await request.post("/api/crm/leads", {
      headers: ALPHA_HEADERS,
      data: {
        id: allocatedId,
        itemType: "cerere",
        category: "cerere",
        title: "Cerere 3 camere Herăstrău / Aviatorilor",
        price: "250.000 €",
        zone: "Herăstrău",
        transactionType: "Vanzare",
        categoria: "Apartamente",
        status: "Activ",
        sourceLeadId: createdLeadId,
        clientName: "Maria Cumparator",
        clientPhone: "0733111222",
      },
    });
    expect(cerereRes.status()).toBe(201);
    const cerereJson = await cerereRes.json();
    createdCerereId = cerereJson.data.id;
    expect(createdCerereId).toBe(allocatedId);

    const verifyCerere = await request.get(`/api/crm/leads/${createdCerereId}`, {
      headers: ALPHA_HEADERS,
    });
    expect(verifyCerere.status()).toBe(200);
    const verifyJson = await verifyCerere.json();
    expect(verifyJson.data.itemType).toBe("cerere");
    expect(verifyJson.data.sourceLeadId).toBe(createdLeadId);
  });

  test("4. Inline editing updates persist across canonical lead and slim summary projection", async ({
    request,
  }) => {
    const patchRes = await request.patch(`/api/crm/leads/${createdLeadId}`, {
      headers: ALPHA_HEADERS,
      data: {
        title: "Apartament 3 camere Herastrau Renovare Premium",
        price: "239.000 €",
        zone: "Herăstrău Nord",
        status: "Rezervat",
      },
    });
    expect(patchRes.status()).toBe(200);

    const verifyRes = await request.get(`/api/crm/leads/${createdLeadId}`, {
      headers: ALPHA_HEADERS,
    });
    expect(verifyRes.status()).toBe(200);
    const verifyData = (await verifyRes.json()).data;
    expect(verifyData.title).toBe("Apartament 3 camere Herastrau Renovare Premium");
    expect(verifyData.price).toBe("239.000 €");
    expect(verifyData.status).toBe("Rezervat");

    // Verify slim summary stayed synchronized after inline edit
    const summaryRes = await request.get(`/api/crm/leads_summary/${createdLeadId}`, {
      headers: ALPHA_HEADERS,
    });
    expect(summaryRes.status()).toBe(200);
    const summaryData = (await summaryRes.json()).data;
    expect(summaryData.title).toBe("Apartament 3 camere Herastrau Renovare Premium");
    expect(summaryData.price).toBe("239.000 €");
  });

  test("5. Property photo upload stores immutable 640px max-side and 1600px WebP variants", async ({
    request,
  }) => {
    const portraitDataUrl = await createSamplePortraitPngDataUrl();
    const uploadRes = await request.post("/api/upload-photo", {
      headers: ALPHA_HEADERS,
      data: {
        propertyId: createdLeadId,
        fileName: "living-portrait.png",
        dataUrl: portraitDataUrl,
      },
    });
    expect(uploadRes.status()).toBe(200);
    const uploadJson = await uploadRes.json();
    expect(uploadJson.success).toBe(true);
    expect(uploadJson.url).toContain(`/api/storage/media/`);
    expect(uploadJson.thumbUrl).toContain("?w=640");
    expect(uploadJson.fullUrl).toContain("?w=1600");
    uploadedPhotoUrl = uploadJson.url;

    // Fetch pre-generated 640px max-side WebP thumbnail and confirm storage HIT + immutable cache
    const thumbRes = await request.get(`${uploadedPhotoUrl}?w=640`, {
      headers: { Accept: "image/webp,image/*,*/*;q=0.8" },
    });
    expect(thumbRes.status()).toBe(200);
    expect(thumbRes.headers()["x-media-variant-cache"]).toBe("HIT");
    expect(thumbRes.headers()["cache-control"]).toContain("immutable");

    // Attach uploaded photo to our property lead for the public share test
    const attachRes = await request.patch(`/api/crm/leads/${createdLeadId}`, {
      headers: ALPHA_HEADERS,
      data: {
        coverImage: uploadedPhotoUrl,
        images: [uploadedPhotoUrl],
      },
    });
    expect(attachRes.status()).toBe(200);
  });

  test("6. Public share link renders in Chromium with OG tags and zero private owner PII leaks", async ({
    page,
    request,
  }) => {
    // 6a. Public JSON endpoint must sanitize all private owner fields
    const apiRes = await request.get(`/api/public-property/${createdLeadId}`);
    expect(apiRes.status()).toBe(200);
    const publicBody = await apiRes.text();
    expect(publicBody).toContain("Apartament 3 camere Herastrau Renovare Premium");
    expect(publicBody).not.toContain("0722999888");
    expect(publicBody).not.toContain("secret.owner@example.com");
    expect(publicBody).not.toContain("CONFIDENTIAL_COMMISSION_3PCT");

    // 6b. SSR HTML & live browser render of /share/:id
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));

    const navRes = await page.goto(`/share/${createdLeadId}`, { waitUntil: "domcontentloaded" });
    expect(navRes?.status()).toBe(200);

    const html = await page.content();
    expect(html).toContain('property="og:title"');
    expect(html).not.toContain("0722999888");
    expect(html).not.toContain("CONFIDENTIAL_COMMISSION_3PCT");

    await expect(
      page.getByText("Apartament 3 camere Herastrau Renovare Premium").first()
    ).toBeVisible({ timeout: 15_000 });
    expect(pageErrors).toEqual([]);
  });

  test("7. Electronic contract PDF generation produces valid A4 PDF binary with SHA-256 hash", async ({
    request,
  }) => {
    const pdfRes = await request.post("/api/contracts/render-pdf", {
      headers: ALPHA_HEADERS,
      data: {
        title: "Contract de Intermediere E2E",
        documentType: "Contract Intermediere",
        documentCode: "CTR-E2E-001",
        agencyName: "Agency Alpha",
        showSignaturePlaceholders: true,
        includeAuditAnnex: true,
        blocks: [
          {
            id: "b1",
            type: "heading",
            text: "CONTRACT DE INTERMEDIERE IMOBILIARA",
            align: "center",
          },
          {
            id: "b2",
            type: "paragraph",
            text: "Incheiat astazi intre Agency Alpha si clientul cumparator pentru imobilul P99001.",
          },
        ],
        signatureFields: [
          {
            id: "sig_1",
            signerIndex: 1,
            label: "Semnatura Client",
            page: 1,
            xPct: 60,
            yPct: 75,
            widthPct: 28,
            heightPct: 9,
          },
        ],
        signers: [
          {
            signerIndex: 1,
            label: "Client Cumparator",
            fullName: "Maria Cumparator",
            email: "maria@example.com",
            status: "pending",
          },
        ],
      },
    });
    expect(pdfRes.status()).toBe(200);
    const pdfJson = await pdfRes.json();
    expect(pdfJson.success).toBe(true);
    expect(pdfJson.data.pageCount).toBeGreaterThanOrEqual(1);
    expect(typeof pdfJson.data.sha256).toBe("string");
    expect(pdfJson.data.sha256.length).toBe(64);

    const pdfBytes = Buffer.from(pdfJson.data.pdfBase64, "base64");
    expect(pdfBytes.subarray(0, 5).toString("ascii")).toBe("%PDF-");
    expect(pdfBytes.length).toBeGreaterThan(1000);
  });

  test("8. Public electronic contract signing session renders in browser without errors", async ({
    page,
    request,
  }) => {
    const regRes = await request.post("/api/contracts/register-sessions", {
      headers: ALPHA_HEADERS,
      data: {
        contractId: "ctr_e2e_001",
        contractCode: "CTR-E2E-001",
        templateCode: "TPL-01",
        templateName: "Contract Intermediere",
        documentType: "Contract",
        pageCount: 1,
        agencyName: "Agency Alpha",
        agentName: "Alpha Owner",
        renderedBlocks: [
          {
            id: "b1",
            type: "paragraph",
            text: "Obiectul contractului: intermediere achizitie apartament P99001.",
          },
        ],
        signatureFields: [
          {
            id: "sig_1",
            signerIndex: 1,
            label: "Semnatura Client",
            page: 1,
            xPct: 60,
            yPct: 75,
            widthPct: 28,
            heightPct: 9,
          },
        ],
        signers: [
          {
            signerIndex: 1,
            label: "Client Cumparator",
            fullName: "Maria Cumparator",
            email: "maria@example.com",
          },
        ],
      },
    });
    expect(regRes.status()).toBe(200);
    const regJson = await regRes.json();
    expect(regJson.success).toBe(true);
    signingToken = regJson.data.signers?.[0]?.token || "";
    expect(signingToken.length).toBeGreaterThanOrEqual(16);

    // Public session API loads cleanly without auth
    const sessionApiRes = await request.get(`/api/public/contracts/sign/${signingToken}`);
    expect(sessionApiRes.status()).toBe(200);
    const sessionData = (await sessionApiRes.json()).data;
    expect(sessionData.contractCode).toBe("CTR-E2E-001");

    // Browser renders /semnare/:token with zero page errors
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => pageErrors.push(err.message));
    const navRes = await page.goto(`/semnare/${signingToken}`, { waitUntil: "domcontentloaded" });
    expect(navRes?.status()).toBe(200);
    await expect(page.locator("body")).toContainText("Agency Alpha", { timeout: 15_000 });
    await expect(page.locator("body")).toContainText("Confirm și semnez", { timeout: 15_000 });
    expect(pageErrors).toEqual([]);
  });

  test("9. Real-time client error tracking deduplicates reports and redacts secrets", async ({
    request,
  }) => {
    const reportPayload = {
      name: "TypeError",
      message: "Cannot read properties of undefined Bearer secret_token_1234567890",
      route: "/leads/P99001?token=sensitive",
      component: "PropertyDetailModal",
      kind: "react_boundary",
    };

    const first = await request.post("/api/observability/client-error", {
      data: reportPayload,
    });
    expect(first.status()).toBe(202);
    const firstJson = await first.json();
    expect(firstJson.success).toBe(true);
    expect(firstJson.count).toBe(1);

    // Duplicate error increments count under the same fingerprint
    const second = await request.post("/api/observability/client-error", {
      data: reportPayload,
    });
    expect(second.status()).toBe(202);
    const secondJson = await second.json();
    expect(secondJson.errorId).toBe(firstJson.errorId);
    expect(secondJson.count).toBe(2);

    // Super Admin metrics expose redacted error group without leaking Bearer token or query string
    const metricsRes = await request.get("/api/platform/observability/metrics", {
      headers: SUPER_ADMIN_HEADERS,
    });
    expect(metricsRes.status()).toBe(200);
    const metricsJson = await metricsRes.json();
    const groups = metricsJson.data?.observability?.recentErrorGroups || [];
    const tracked = groups.find((g: any) => g.id === firstJson.errorId);
    expect(tracked).toBeTruthy();
    expect(tracked.count).toBe(2);
    expect(tracked.route).toBe("/leads/P99001");
    expect(tracked.message).not.toContain("secret_token_1234567890");
    expect(tracked.message).toContain("[REDACTED]");
  });

  test("10. Production SLO alerts fire on error spike, enforce Super Admin auth, and support acknowledgement", async ({
    request,
  }) => {
    // Non-admin and unauthenticated callers must be rejected
    const unauthAlerts = await request.get("/api/platform/observability/alerts");
    expect(unauthAlerts.status()).toBe(401);
    const tenantAlerts = await request.get("/api/platform/observability/alerts", {
      headers: ALPHA_HEADERS,
    });
    expect(tenantAlerts.status()).toBe(403);

    // Trigger 3rd client error (test server sets OBS_ALERT_CLIENT_ERRORS_WARN_COUNT=3)
    const third = await request.post("/api/observability/client-error", {
      data: {
        name: "RangeError",
        message: "Synthetic E2E spike check",
        route: "/proprietati/P99001",
        kind: "error",
      },
    });
    expect(third.status()).toBe(202);

    // Super Admin receives active client_error_spike alert
    const alertsRes = await request.get("/api/platform/observability/alerts", {
      headers: SUPER_ADMIN_HEADERS,
    });
    expect(alertsRes.status()).toBe(200);
    const alertsData = (await alertsRes.json()).data;
    expect(alertsData.sloSummary.clientErrorsInWindow).toBeGreaterThanOrEqual(3);
    const spikeAlert = alertsData.activeAlerts.find(
      (a: any) => a.id === "slo_client_error_spike"
    );
    expect(spikeAlert).toBeTruthy();
    expect(["warning", "critical"]).toContain(spikeAlert.severity);

    // Acknowledge the active alert as Super Admin
    const ackRes = await request.post("/api/platform/observability/alerts/slo_client_error_spike/ack", {
      headers: SUPER_ADMIN_HEADERS,
    });
    expect(ackRes.status()).toBe(200);
    const ackData = (await ackRes.json()).data;
    expect(ackData.acknowledgedAt).toBeTruthy();
  });
});
