export function hasCloudflareConfig(): boolean {
  return Boolean(
    process.env.CLOUDFLARE_ACCOUNT_ID && process.env.CLOUDFLARE_API_TOKEN
  );
}

function getCloudflareCredentials() {
  const accountId = process.env.CLOUDFLARE_ACCOUNT_ID;
  const token = process.env.CLOUDFLARE_API_TOKEN;
  if (!accountId || !token) {
    throw new Error(
      "CLOUDFLARE_ACCOUNT_ID or CLOUDFLARE_API_TOKEN is not configured in environment variables."
    );
  }
  return { accountId, token };
}

export async function generateCloudflareImage(
  prompt: string,
  steps = 4
): Promise<string> {
  const { accountId, token } = getCloudflareCredentials();
  const clampedSteps = Math.max(1, Math.min(8, Math.round(steps)));

  const response = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/black-forest-labs/flux-1-schnell`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt,
        steps: clampedSteps,
      }),
    }
  );

  const contentType = response.headers.get("content-type") || "";
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Cloudflare image generation failed (${response.status}): ${errText}`);
  }

  if (contentType.includes("application/json")) {
    const json = (await response.json()) as {
      success?: boolean;
      result?: { image?: string };
      errors?: Array<{ message?: string }>;
    };
    if (!json.result?.image) {
      throw new Error(
        json.errors?.[0]?.message || "Cloudflare Workers AI returned no image payload."
      );
    }
    return `data:image/jpeg;base64,${json.result.image}`;
  }

  const arrayBuffer = await response.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  const mime = contentType.startsWith("image/") ? contentType.split(";")[0] : "image/png";
  return `data:${mime};base64,${base64}`;
}

export async function editCloudflareImage(
  imageBase64: string,
  prompt: string,
  strength = 0.65
): Promise<string> {
  const { accountId, token } = getCloudflareCredentials();
  const cleanBase64 = imageBase64.replace(/^data:image\/[a-zA-Z+]+;base64,/, "");
  const clampedStrength = Math.max(0.2, Math.min(0.95, strength));

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/run/@cf/runwayml/stable-diffusion-v1-5-img2img`;

  // Try image_b64 first; fall back to uint8 byte array if required by model schema
  let response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      prompt,
      image_b64: cleanBase64,
      strength: clampedStrength,
      num_steps: 20,
      guidance: 7.5,
    }),
  });

  if (!response.ok && response.status === 400) {
    const rawBytes = Array.from(Buffer.from(cleanBase64, "base64"));
    response = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt,
        image: rawBytes,
        strength: clampedStrength,
        num_steps: 20,
        guidance: 7.5,
      }),
    });
  }

  const contentType = response.headers.get("content-type") || "";
  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Cloudflare image edit failed (${response.status}): ${errText}`);
  }

  if (contentType.includes("application/json")) {
    const json = (await response.json()) as {
      result?: { image?: string };
      errors?: Array<{ message?: string }>;
    };
    if (!json.result?.image) {
      throw new Error(
        json.errors?.[0]?.message || "Cloudflare image edit returned no image payload."
      );
    }
    return `data:image/png;base64,${json.result.image}`;
  }

  const arrayBuffer = await response.arrayBuffer();
  const base64 = Buffer.from(arrayBuffer).toString("base64");
  const mime = contentType.startsWith("image/") ? contentType.split(";")[0] : "image/png";
  return `data:${mime};base64,${base64}`;
}
