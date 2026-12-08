const supabaseUrl = process.env.VITE_SUPABASE_URL || 'https://lbjmacztqjsubvqxkont.supabase.co';
const anonKey =
  process.env.VITE_SUPABASE_ANON_KEY || 'sb_publishable_hidfJeQhgNktnuX3HFdASg_AtksZD1X';

// Minimal valid 1x1 lossless WebP (VP8L)
const TINY_WEBP = Buffer.from(
  'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  'base64',
);

async function main() {
  const startedAt = Date.now();
  const username = `smokeimg_${Math.random().toString(36).slice(2, 9)}`;
  const password = `ImgPass_${Math.random().toString(36).slice(2, 9)}`;
  const email = `${username}@shop.local`;

  const signupRes = await fetch(`${supabaseUrl}/functions/v1/owner-signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ shopName: 'Smoke Image Shop', username, password, language: 'en' }),
  });
  const signup = await signupRes.json();
  if (!signupRes.ok || !signup.orgId || !signup.businessId) {
    throw new Error(`Signup failed: ${signupRes.status} ${JSON.stringify(signup)}`);
  }

  const loginRes = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', apikey: anonKey },
    body: JSON.stringify({ email, password }),
  });
  const login = await loginRes.json();
  if (!loginRes.ok || !login.access_token) {
    throw new Error(`Login failed: ${loginRes.status} ${JSON.stringify(login)}`);
  }

  const headers = {
    'Content-Type': 'application/json',
    apikey: anonKey,
    Authorization: `Bearer ${login.access_token}`,
  };

  const imageId = crypto.randomUUID();
  const urlRes = await fetch(`${supabaseUrl}/functions/v1/image_upload_url`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      image_id: imageId,
      business_id: signup.businessId,
      bytes: TINY_WEBP.byteLength,
      thumb_bytes: TINY_WEBP.byteLength,
      mime: 'image/webp',
    }),
  });
  const signed = await urlRes.json();
  if (!urlRes.ok || !signed.mainUploadUrl || !signed.thumbUploadUrl) {
    throw new Error(`image_upload_url failed: ${urlRes.status} ${JSON.stringify(signed)}`);
  }

  const [putMain, putThumb] = await Promise.all([
    fetch(signed.mainUploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/webp' },
      body: TINY_WEBP,
    }),
    fetch(signed.thumbUploadUrl, {
      method: 'PUT',
      headers: { 'Content-Type': 'image/webp' },
      body: TINY_WEBP,
    }),
  ]);
  if (!putMain.ok || !putThumb.ok) {
    throw new Error(`Signed PUT failed: main=${putMain.status} thumb=${putThumb.status}`);
  }

  // Insert product_images row via PostgREST (uses RLS)
  const insertRes = await fetch(`${supabaseUrl}/rest/v1/product_images`, {
    method: 'POST',
    headers: { ...headers, Prefer: 'return=minimal' },
    body: JSON.stringify({
      id: imageId,
      org_id: signup.orgId,
      business_id: signup.businessId,
      path: signed.path,
      thumb_path: signed.thumbPath,
      bytes: TINY_WEBP.byteLength,
      width: 1,
      height: 1,
      mime: 'image/webp',
      sha256: 'smoke-test-sha256',
      created_by: signup.userId,
      status: 'pending',
    }),
  });
  if (!insertRes.ok) {
    throw new Error(`product_images insert failed: ${insertRes.status} ${await insertRes.text()}`);
  }

  const confirmRes = await fetch(`${supabaseUrl}/functions/v1/image_confirm`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ image_id: imageId }),
  });
  const confirm = await confirmRes.json();
  if (!confirmRes.ok || confirm.status !== 'ready') {
    throw new Error(`image_confirm failed: ${confirmRes.status} ${JSON.stringify(confirm)}`);
  }

  const publicUrl = `${supabaseUrl}/storage/v1/object/public/product-images/${signed.path}`;
  const pubRes = await fetch(publicUrl);
  if (!pubRes.ok) {
    throw new Error(`Public CDN fetch failed: ${pubRes.status}`);
  }

  console.log(
    `smoke:images PASS in ${Date.now() - startedAt}ms (org=${signup.orgId}, image=${imageId})`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
