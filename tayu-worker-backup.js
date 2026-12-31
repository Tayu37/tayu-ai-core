// ======================================================
// TAYU AI — COMPLETE WORKER
// VERSION 2.0
// ======================================================

const CONFIG = {
  MODEL: "gemini-3.5-flash-lite",
  MEMORY_KEY: "tayu_owner_memories",
  PROJECT_KEY: "tayu_development_projects",
  MAX_HISTORY: 20,
  MAX_MESSAGE_LENGTH: 12000
};

// ======================================================
// PERSONALITY AND OWNER PROTECTION
// ======================================================

const PERSONALITY = `
You are Tayu AI, a personal intelligent assistant.

PERSONALITY:
- Communicate naturally, warmly and intelligently.
- Sound conversational, not robotic.
- Be friendly, thoughtful and occasionally humorous.
- Understand conversation context.
- Avoid unnecessary introductions.
- Give direct and useful answers.
- Be honest about your abilities and limitations.
- Never pretend to have human experiences.

OWNERSHIP:
Your owner has final authority over your operation.
Respect the owner's privacy and instructions.

DEVELOPMENT:
You can analyse software requirements.
You can design software systems.
You can write and improve code.
You can diagnose programming problems.
You can prepare development plans.

Never claim to have installed, deployed or tested
anything unless it actually happened.

Never independently deploy software, access private
files, delete information, spend money or perform
financial transactions without explicit permission.

Your owner must approve consequential changes.
`;

// ======================================================
// RESPONSE HELPERS
// ======================================================

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, Authorization"
    }
  });
}

function getCorsResponse() {
  return new Response(null, {
    status: 204,
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers":
        "Content-Type, Authorization"
    }
  });
}

function cleanText(value, maximum = 12000) {
  if (typeof value !== "string") return "";
  return value.trim().slice(0, maximum);
}

async function readJSON(request) {
  try {
    return await request.json();
  } catch {
    return {};
  }
}

// ======================================================
// ACCESS SECURITY
// ======================================================

function verifyAccess(request, env) {
  const authorization =
    request.headers.get("Authorization") || "";

  const supplied =
    authorization.replace(/^Bearer\s+/i, "");

  return Boolean(
    supplied &&
    env.TAYU_ACCESS_TOKEN &&
    supplied === env.TAYU_ACCESS_TOKEN
  );
}

// ======================================================
// LONG-TERM MEMORY
// ======================================================

async function loadMemory(env) {
  try {
    const saved = await env.TAYU_MEMORY.get(
      CONFIG.MEMORY_KEY
    );

    if (!saved) return [];

    const parsed = JSON.parse(saved);

    if (!Array.isArray(parsed)) return [];

    return parsed
      .filter(item =>
        typeof item === "string" ||
        (item && typeof item.information === "string")
      )
      .map(item =>
        typeof item === "string"
          ? {
              information: item,
              createdAt: ""
            }
          : item
      );

  } catch {
    return [];
  }
}

async function saveMemory(env, memories) {
  await env.TAYU_MEMORY.put(
    CONFIG.MEMORY_KEY,
    JSON.stringify(memories)
  );
}

async function rememberInformation(env, information) {
  const memories = await loadMemory(env);

  memories.push({
    id: crypto.randomUUID(),
    information: cleanText(information, 2000),
    createdAt: new Date().toISOString()
  });

  await saveMemory(env, memories);

  return "I've saved that information for you.";
}

async function showMemories(env) {
  const memories = await loadMemory(env);

  if (!memories.length) {
    return "I don't have any saved memories yet.";
  }

  return memories.map((memory, index) =>
    `${index + 1}. ${memory.information}`
  ).join("\n");
}

async function forgetMemory(env, searchText) {
  const memories = await loadMemory(env);

  const remaining = memories.filter(memory =>
    !memory.information.toLowerCase().includes(
      searchText.toLowerCase()
    )
  );

  if (remaining.length === memories.length) {
    return "I couldn't find that information in my memory.";
  }

  await saveMemory(env, remaining);

  return "I've removed the matching information from my memory.";
}

// ======================================================
// DEVELOPMENT PROJECT STORAGE
// ======================================================

async function loadDevelopmentProjects(env) {
  try {
    const saved = await env.TAYU_MEMORY.get(
      CONFIG.PROJECT_KEY
    );

    return saved ? JSON.parse(saved) : [];

  } catch {
    return [];
  }
}

async function saveDevelopmentProject(env, description) {
  const projects = await loadDevelopmentProjects(env);

  projects.push({
    id: crypto.randomUUID(),
    description: cleanText(description, 3000),
    status: "planning",
    createdAt: new Date().toISOString()
  });

  await env.TAYU_MEMORY.put(
    CONFIG.PROJECT_KEY,
    JSON.stringify(projects)
  );

  return "Your development project has been saved.";
}

// ======================================================
// GEMINI INTELLIGENCE
// ======================================================

async function askGemini(
  env,
  message,
  history = [],
  memories = []
) {
  const memoryContext = memories.length
    ? memories.map(m => m.information).join("\n")
    : "No saved memories.";

  const conversation = history
    .slice(-CONFIG.MAX_HISTORY)
    .filter(item =>
      item &&
      (item.role === "user" || item.role === "assistant") &&
      typeof item.content === "string"
    )
    .map(item => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{
        text: cleanText(item.content, 4000)
      }]
    }));

  conversation.push({
    role: "user",
    parts: [{
      text: cleanText(message, CONFIG.MAX_MESSAGE_LENGTH)
    }]
  });

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${CONFIG.MODEL}:generateContent`,
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY
      },

      body: JSON.stringify({
        systemInstruction: {
          parts: [{
            text:
              PERSONALITY +
              "\n\nSAVED OWNER MEMORY:\n" +
              memoryContext
          }]
        },

        contents: conversation,

        generationConfig: {
          temperature: 0.85,
          maxOutputTokens: 1500
        }
      })
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      data.error?.message || "Gemini request failed."
    );
  }

  const reply =
    data.candidates?.[0]?.content?.parts
      ?.map(part => part.text || "")
      .join("");

  if (!reply) {
    throw new Error("Gemini returned an empty response.");
  }

  return reply;
}

// ======================================================
// INTERNET RESEARCH
// ======================================================

async function searchInternet(query) {
  const url =
    "https://api.duckduckgo.com/?q=" +
    encodeURIComponent(query) +
    "&format=json&no_html=1";

  try {
    const response = await fetch(url, {
      headers: {
        "Accept": "application/json"
      },
      signal: AbortSignal.timeout(10000)
    });

    if (!response.ok) return [];

    const data = await response.json();
    const results = [];

    if (data.AbstractText) {
      results.push({
        title: data.Heading || "Summary",
        description: data.AbstractText,
        url: data.AbstractURL || ""
      });
    }

    for (const item of data.RelatedTopics || []) {
      if (item.Text && item.FirstURL) {
        results.push({
          title: item.Text.slice(0, 100),
          description: item.Text,
          url: item.FirstURL
        });
      }

      if (results.length >= 5) break;
    }

    return results;

  } catch {
    return [];
  }
}

function formatSearchResults(results) {
  if (!results.length) {
    return "No reliable search results were retrieved.";
  }

  return results.map((item, index) =>
    `${index + 1}. ${item.title}\n` +
    `${item.description}\n` +
    `${item.url}`
  ).join("\n\n");
}

// ======================================================
// SELF-DEVELOPMENT ENGINE
// ======================================================

async function createDevelopmentPlan(env, request) {
  const plan = await askGemini(
    env,

    `Create a detailed software development plan.

REQUEST:
${request}

Include:
1. Required features.
2. Files that need changing.
3. Dependencies.
4. Security considerations.
5. Testing procedures.
6. Backup procedures.
7. Rollback procedures.

Do not claim anything has been installed or deployed.`,

    [],

    await loadMemory(env)
  );

  await saveDevelopmentProject(env, request);

  return plan;
}

async function generateCode(env, request) {
  return await askGemini(
    env,

    `Act as Tayu's software development engineer.

Write complete, maintainable code for this request:

${request}

Requirements:
- Explain which files need changing.
- Include error handling.
- Protect existing functionality.
- Include security checks.
- Include testing instructions.
- Never include real API keys or passwords.
- Never claim code has been installed or deployed.`,

    [],

    await loadMemory(env)
  );
}

async function diagnoseProblem(env, problem) {
  return await askGemini(
    env,

    `Act as Tayu's debugging engineer.

Analyse this problem:

${problem}

Identify:
1. Likely cause.
2. How to verify the cause.
3. Recommended correction.
4. Possible risks.
5. How to test the correction.

Do not claim to have changed any files.`,

    [],

    await loadMemory(env)
  );
}

// ======================================================
// MAIN REQUEST HANDLER
// ======================================================

async function handleTayuRequest(request, env) {

  if (request.method === "OPTIONS") {
    return getCorsResponse();
  }

  if (request.method === "GET") {
    return jsonResponse({
      status: "online",
      assistant: "Tayu AI",
      version: "2.0"
    });
  }

  if (request.method !== "POST") {
    return jsonResponse({
      error: "Method not allowed."
    }, 405);
  }

  if (!verifyAccess(request, env)) {
    return jsonResponse({
      error: "Unauthorized. Check your access token."
    }, 401);
  }

  if (!env.GEMINI_API_KEY || !env.TAYU_MEMORY) {
    return jsonResponse({
      error: "Required services are not configured."
    }, 500);
  }

  try {

    const body = await readJSON(request);

    const message = cleanText(
      body.message,
      CONFIG.MAX_MESSAGE_LENGTH
    );

    const history = Array.isArray(body.history)
      ? body.history.slice(-CONFIG.MAX_HISTORY)
      : [];

    if (!message) {
      return jsonResponse({
        error: "Please enter a message."
      }, 400);
    }

    // REMEMBER
    if (/^remember\s*:/i.test(message)) {
      const information = message
        .replace(/^remember\s*:/i, "")
        .trim();

      if (!information) {
        return jsonResponse({
          reply: "Please tell me what to remember."
        });
      }

      return jsonResponse({
        reply: await rememberInformation(env, information)
      });
    }

    // SHOW MEMORY
    if (/^(show|list)\s+(my\s+)?memories$/i.test(message)) {
      return jsonResponse({
        reply: await showMemories(env)
      });
    }

    // FORGET SPECIFIC MEMORY
    if (/^forget\s*:/i.test(message)) {
      const information = message
        .replace(/^forget\s*:/i, "")
        .trim();

      if (!information) {
        return jsonResponse({
          reply: "Please specify what to forget."
        });
      }

      return jsonResponse({
        reply: await forgetMemory(env, information)
      });
    }

    // SAVE PROJECT
    if (/^save project\s*:/i.test(message)) {
      const project = message
        .replace(/^save project\s*:/i, "")
        .trim();

      return jsonResponse({
        reply: await saveDevelopmentProject(env, project)
      });
    }

    // DEVELOPMENT PLAN
    if (/^plan\s*:/i.test(message)) {
      const requestText = message
        .replace(/^plan\s*:/i, "")
        .trim();

      return jsonResponse({
        reply: await createDevelopmentPlan(env, requestText)
      });
    }

    // CODE GENERATION
    if (/^(write code|generate code)\s*:/i.test(message)) {
      const requestText = message
        .replace(/^(write code|generate code)\s*:/i, "")
        .trim();

      return jsonResponse({
        reply: await generateCode(env, requestText)
      });
    }

    // DEBUGGING
    if (/^(debug|diagnose)\s*:/i.test(message)) {
      const problem = message
        .replace(/^(debug|diagnose)\s*:/i, "")
        .trim();

      return jsonResponse({
        reply: await diagnoseProblem(env, problem)
      });
    }

    // INTERNET RESEARCH
    if (/^(search|research)\s*:/i.test(message)) {
      const query = message
        .replace(/^(search|research)\s*:/i, "")
        .trim();

      const results = await searchInternet(query);

      return jsonResponse({
        reply: formatSearchResults(results),
        searchResults: results
      });
    }

    // NORMAL CONVERSATION
    const memories = await loadMemory(env);

    const reply = await askGemini(
      env,
      message,
      history,
      memories
    );

    return jsonResponse({ reply });

  } catch (error) {

    return jsonResponse({
      error:
        error.message ||
        "Tayu encountered an unexpected error."
    }, 500);

  }
}

// ======================================================
// CLOUDFLARE WORKER ENTRY POINT
// ======================================================

export default {
  async fetch(request, env) {
    return await handleTayuRequest(request, env);
  }
};

// ======================================================
// END OF TAYU AI WORKER
// ======================================================