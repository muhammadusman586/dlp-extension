const HIGH_RISK_DOMAINS: readonly string[] = ['pastebin.com', 'reddit.com'];

const CC_PATTERN = /\b(?:\d[ -]*?){13,19}\b/g;

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

interface DLPRequest {
  pastedText: string;
  destinationUrl: string;
}

interface DLPResponse {
  risk: 'High Risk' | 'Medium Risk' | 'Low Risk' | 'Safe';
  factors: {
    creditCardDetected: boolean;
    highRiskDestination: boolean;
    destinationDomain: string;
  };
  timestamp: string;
}

function luhnCheck(digits: string): boolean {
  let sum = 0;
  let alternate = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let n = parseInt(digits[i], 10);
    if (alternate) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    sum += n;
    alternate = !alternate;
  }
  return sum % 10 === 0;
}

function containsCreditCard(text: string): boolean {
  const truncated = text.slice(0, 10000);
  CC_PATTERN.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CC_PATTERN.exec(truncated)) !== null) {
    const digits = match[0].replace(/[ -]/g, '');
    if (digits.length >= 13 && digits.length <= 19 && luhnCheck(digits)) {
      return true;
    }
  }
  return false;
}

function isHighRiskDestination(url: string): { risky: boolean; domain: string } {
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    for (const domain of HIGH_RISK_DOMAINS) {
      if (hostname === domain || hostname.endsWith('.' + domain)) {
        return { risky: true, domain };
      }
    }
    return { risky: false, domain: hostname };
  } catch {
    return { risky: false, domain: '' };
  }
}

function evaluateRisk(ccDetected: boolean, highRisk: boolean): DLPResponse['risk'] {
  if (ccDetected && highRisk) return 'High Risk';
  if (ccDetected) return 'Medium Risk';
  if (highRisk) return 'Low Risk';
  return 'Safe';
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
  });
}

export default {
  async fetch(request: Request): Promise<Response> {
    console.log("Received request:", request.headers.values());
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }

    const contentType = request.headers.get('Content-Type') || '';
    if (!contentType.startsWith('application/json')) {
      return jsonResponse({ error: 'Content-Type must be application/json' }, 415);
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }

    const { pastedText, destinationUrl } = body as Record<string, unknown>;
    if (typeof pastedText !== 'string' || typeof destinationUrl !== 'string') {
      return jsonResponse(
        { error: 'Request must include "pastedText" (string) and "destinationUrl" (string)' },
        422,
      );
    }

    const ccDetected = containsCreditCard(pastedText);
    const dest = isHighRiskDestination(destinationUrl);
    const risk = evaluateRisk(ccDetected, dest.risky);

    const response: DLPResponse = {
      risk,
      factors: {
        creditCardDetected: ccDetected,
        highRiskDestination: dest.risky,
        destinationDomain: dest.domain,
      },
      timestamp: new Date().toISOString(),
    };

    return jsonResponse(response, 200);
  },
};
