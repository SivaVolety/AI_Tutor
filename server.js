import http from "http";
import fs from "fs";
import path from "path";

const PORT = 3000;
const PUBLIC_DIR = path.join(process.cwd(), "public");

const server = http.createServer((req, res) => {
  console.log(req.method, req.url);

  // ---------- SERVE FRONTEND ----------
  if (req.method === "GET") {
    const filePath = path.join(
      PUBLIC_DIR,
      req.url === "/" ? "index.html" : req.url
    );

    if (!fs.existsSync(filePath)) {
      res.writeHead(404);
      res.end("404 - File not found");
      return;
    }

    const ext = path.extname(filePath);
    const contentType =
      {
        ".html": "text/html",
        ".css": "text/css",
        ".js": "application/javascript",
      }[ext] || "text/plain";

    res.writeHead(200, { "Content-Type": contentType });
    res.end(fs.readFileSync(filePath));
    return;
  }

  // ---------- AI REQUEST ----------
  if (req.method === "POST" && req.url === "/ask") {
    let body = "";

    req.on("data", chunk => (body += chunk));
    req.on("end", async () => {
      try {
        const { question, systemPrompt } = JSON.parse(body);

        const prompt = `${systemPrompt}

Student question: ${question}

Respond directly as a tutor (no preamble, no thinking process):`;

        const ollamaRes = await fetch(
          "http://localhost:11434/api/generate",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: "llama3.2:3b",  // Changed from deepseek-r1:7b
              prompt,
              stream: false,
              options: {
                temperature: 0.7,
                num_predict: 512
              }
            })
          }
        );

        if (!ollamaRes.ok) {
          throw new Error("Ollama request failed");
        }

        const data = await ollamaRes.json();
        let reply = data.response.trim();

        // ========== EXTRACT ONLY THE TEACHING CONTENT ==========
        
        // Strategy: Find where the structured teaching starts (after all the thinking)
        // Look for the pattern "To [verb]" which indicates the start of teaching
        const teachingStartPatterns = [
          /To\s+(solve|find|calculate|multiply|add|subtract|divide|understand|work|figure)/i,
          /Let's\s+(solve|find|work|figure)/i,
        ];
        
        let teachingStart = -1;
        for (const pattern of teachingStartPatterns) {
          const matches = [...reply.matchAll(new RegExp(pattern, 'gi'))];
          // Find the LAST occurrence (usually the actual teaching, not the thinking)
          if (matches.length > 0) {
            const lastMatch = matches[matches.length - 1];
            teachingStart = lastMatch.index;
          }
        }
        
        if (teachingStart > 0) {
          reply = reply.substring(teachingStart);
        }
        
        // Remove any remaining thinking text before bullet points
        const bulletStart = reply.search(/^[•\-\*]|\n[•\-\*]/m);
        if (bulletStart > 100) {
          // If there's more than 100 chars before bullets, something is wrong
          const textBeforeBullets = reply.substring(0, bulletStart);
          // Keep only the last sentence before bullets (likely the intro)
          const sentences = textBeforeBullets.split(/[.!?]\s+/);
          if (sentences.length > 1) {
            reply = sentences[sentences.length - 1] + reply.substring(bulletStart);
          }
        }
        
        // Remove meta-commentary and thinking phrases
        const removePatterns = [
          /^.*?(Alright|Okay|Hmm|Well|So),.*?[.!]\s*/i,
          /^.*?I've got this.*?[.!]\s*/i,
          /^.*?I need to.*?[.!]\s*/i,
          /^.*?I remember.*?[.!]\s*/i,
          /^.*?I think.*?[.!]\s*/i,
          /^.*?I should.*?[.!]\s*/i,
          /^.*?Let me.*?[.!]\s*/i,
          /^.*?should I check.*?[.!]\s*/i,
          /^.*?Wait a second.*?[.!]\s*/i,
        ];
        
        for (const pattern of removePatterns) {
          reply = reply.replace(pattern, '');
        }
        
        // Clean up formatting
        reply = reply
          .replace(/\n{3,}/g, '\n\n')  // Max 2 newlines
          .replace(/^\s*[•\-\*]\s*/gm, '• ')  // Normalize bullets
          .trim();

        // If reply is still too long or looks like thinking, try one more extraction
        if (reply.length > 800 || /^(Alright|Okay|Hmm|I)/i.test(reply)) {
          // Find the LAST occurrence of "To solve/multiply/etc"
          const lastTeachingMatch = reply.match(/(?:^|\n)(To\s+\w+.*?)$/s);
          if (lastTeachingMatch) {
            reply = lastTeachingMatch[1].trim();
          }
        }

        // Final fallback
        if (!reply || reply.length < 20) {
          reply = "I'd be happy to help you understand this concept. Could you provide more details about what you're trying to learn?";
        }

        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ reply }));

      } catch (err) {
        console.error(err);
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            reply:
              "AI error. Make sure Ollama is running with: ollama run llama3.2:3b"
          })
        );
      }
    });
    return;
  }

  res.writeHead(404);
  res.end("Not found");
});

server.listen(PORT, () => {
  console.log(`✅ AI Tutor running at http://localhost:${PORT}`);
  console.log(`🧠 Using model: llama3.2:3b`);
  console.log(`📚 Response parsing: ENABLED`);
});