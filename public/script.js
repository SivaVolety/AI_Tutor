const askBtn = document.getElementById("askBtn");
const userInput = document.getElementById("userInput");
const responseDiv = document.getElementById("response");

askBtn.addEventListener("click", async () => {
  const question = userInput.value.trim();
  if (!question) return;

  responseDiv.textContent = "Thinking...";

  const res = await fetch("/ask", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question })
  });

  const data = await res.json();
  responseDiv.textContent = data.reply;
});
