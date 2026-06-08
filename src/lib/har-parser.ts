// HAR 文件解析工具

interface HarEntry {
  _resourceType?: string;
  time?: number;
  request: {
    method: string;
    url: string;
    headers: { name: string; value: string }[];
    queryString: { name: string; value: string }[];
    postData?: {
      mimeType: string;
      text?: string;
    };
  };
  response: {
    status: number;
    statusText?: string;
    headers: { name: string; value: string }[];
    content?: {
      mimeType: string;
      text?: string;
      size?: number;
    };
  };
}

interface HarFile {
  log: {
    entries: HarEntry[];
  };
}

// 噪音过滤：静态资源、预检请求、常见追踪请求
const NOISE_EXTENSIONS = [
  ".js", ".css", ".png", ".jpg", ".jpeg", ".gif", ".svg", ".ico",
  ".woff", ".woff2", ".ttf", ".eot", ".mp4", ".webp", ".map",
];

const NOISE_MIME_TYPES = [
  "image/", "font/", "text/css", "text/html", "application/javascript",
  "application/x-javascript",
];

const NOISE_DOMAINS = [
  "challenges.cloudflare.com",
  "google-analytics.com", "googletagmanager.com",
  "facebook.com", "doubleclick.net",
  "hotjar.com", "clarity.ms",
];

/** 判断一个 HAR entry 是否为噪音请求 */
export function isNoiseEntry(entry: HarEntry, allowedHeaders: string[]): boolean {
  const { request, response } = entry;
  const url = request.url;

  // 只保留更像业务 API 的 fetch/xhr，请求类型已知时优先使用
  if (entry._resourceType && !["fetch", "xhr"].includes(entry._resourceType)) {
    return true;
  }

  // OPTIONS 预检请求
  if (request.method === "OPTIONS") return true;

  // 静态资源文件扩展名
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname.toLowerCase();
    if (NOISE_EXTENSIONS.some((ext) => pathname.endsWith(ext))) return true;

    // Cloudflare 挑战/监控流量
    if (pathname.startsWith("/cdn-cgi/")) return true;

    // 噪音域名
    if (NOISE_DOMAINS.some((domain) => urlObj.hostname.includes(domain))) return true;
  } catch {
    // URL 解析失败，保留
  }

  // 响应的 MIME 类型
  const responseMime = response.content?.mimeType || "";
  if (NOISE_MIME_TYPES.some((t) => responseMime.startsWith(t))) return true;

  return false;
}

/** 根据 allowedHeaders 白名单清洗请求头 */
export function filterHeaders(
  headers: { name: string; value: string }[],
  allowedHeaders: string[]
): Record<string, string> {
  const allowed = new Set(allowedHeaders.map((h) => h.toLowerCase()));
  const result: Record<string, string> = {};
  for (const h of headers) {
    if (allowed.has(h.name.toLowerCase())) {
      result[h.name] = h.value;
    }
  }
  return result;
}

function getResponseBodyInfo(response: HarEntry["response"]) {
  const responseMimeType = response.content?.mimeType || "";
  const responseText = response.content?.text || "";

  if (responseText) {
    return {
      responseBody: responseText,
      responseMimeType,
      hasResponseBodyText: true,
      responseBodyMissingReason: "",
    };
  }

  if (!response.content) {
    return {
      responseBody: "",
      responseMimeType,
      hasResponseBodyText: false,
      responseBodyMissingReason: "HAR 记录里没有 response.content",
    };
  }

  if ((response.content.size || 0) > 0) {
    return {
      responseBody: "",
      responseMimeType,
      hasResponseBodyText: false,
      responseBodyMissingReason: "HAR 只保存了响应大小/类型，没有保存 response.content.text",
    };
  }

  if (response.status === 204 || response.status === 304) {
    return {
      responseBody: "",
      responseMimeType,
      hasResponseBodyText: false,
      responseBodyMissingReason: "该响应本身通常没有正文",
    };
  }

  return {
    responseBody: "",
    responseMimeType,
    hasResponseBodyText: false,
    responseBodyMissingReason: "响应体为空或 HAR 未保存正文文本",
  };
}

/** 解析 HAR 文件，返回清洗后的 API 列表 */
export function parseHarFile(
  harData: HarFile,
  allowedHeaders: string[] = ["Content-Type", "Accept", "Authorization"]
): {
  method: string;
  url: string;
  domain: string;
  headers: Record<string, string>;
  queryParams: Record<string, string>;
  body: string;
  responseStatus: number;
  responseStatusText: string;
  responseBody: string;
  responseHeaders: Record<string, string>;
  responseTime: number | null;
  responseMimeType: string;
  hasResponseBodyText: boolean;
  responseBodyMissingReason: string;
  originalHarEntry: string;
}[] {
  if (!harData?.log?.entries || !Array.isArray(harData.log.entries)) {
    return [];
  }

  const results: {
    method: string;
    url: string;
    domain: string;
    headers: Record<string, string>;
    queryParams: Record<string, string>;
    body: string;
    responseStatus: number;
    responseStatusText: string;
    responseBody: string;
    responseHeaders: Record<string, string>;
    responseTime: number | null;
    responseMimeType: string;
    hasResponseBodyText: boolean;
    responseBodyMissingReason: string;
    originalHarEntry: string;
  }[] = [];

  for (const entry of harData.log.entries) {
    if (isNoiseEntry(entry, allowedHeaders)) continue;

    const { request, response } = entry;
    const responseBodyInfo = getResponseBodyInfo(response);

    // 提取 query 参数
    const queryParams: Record<string, string> = {};
    for (const q of request.queryString || []) {
      queryParams[q.name] = q.value;
    }

    // 提取域名
    let domain = "";
    try {
      domain = new URL(request.url).hostname;
    } catch {
      // 忽略
    }

    results.push({
      method: request.method,
      url: request.url,
      domain,
      headers: filterHeaders(request.headers || [], allowedHeaders),
      queryParams,
      body: request.postData?.text || "",
      responseStatus: response.status,
      responseStatusText: response.statusText || "",
      responseBody: responseBodyInfo.responseBody,
      responseHeaders: filterHeaders(response.headers || [], allowedHeaders),
      responseTime: typeof entry.time === "number" ? Math.round(entry.time) : null,
      responseMimeType: responseBodyInfo.responseMimeType,
      hasResponseBodyText: responseBodyInfo.hasResponseBodyText,
      responseBodyMissingReason: responseBodyInfo.responseBodyMissingReason,
      originalHarEntry: JSON.stringify(entry),
    });
  }

  return results;
}
