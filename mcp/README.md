# VWO Examentrainer — MCP Server (Geen API-sleutels nodig)

Met deze **Model Context Protocol (MCP)**-server koppel je **Claude Desktop**, **Gemini CLI**, **Cursor**, **Antigravity** of **ChatGPT** direct aan alle **134 officiële VWO-examens** (4.119 vragen, 8 vakken, 2015–2026) — met je bestaande AI-abonnement, **zonder losse API-sleutels**.

## Beschikbare MCP-tools

| Tool | Beschrijving |
| --- | --- |
| `list_subjects_and_topics` | Overzicht van alle 8 VWO-vakken, officiële syllabus-onderwerpen, jaren en aantallen vragen. |
| `list_exams` | Lijst van officiële examens (gesorteerd op jaar aflopend & tijdvak). |
| `search_questions` | Zoek & filter vragen op vak, onderwerp, jaar, moeilijkheidsgraad (`1–10`) of trefwoord (sluit auteursrechtelijk beperkte vragen automatisch uit). |
| `get_question_detail` | Haal volledige vraagtekst, brontekst (`ExamContext`) en optioneel (`include_answer: true`) modelantwoord + CvTE-correctievoorschrift op. |
| `generate_practice_exam` | Genereer een unieke VWO-oefentoets (`balanced_exam`, `custom_topics`, of `topic_practice`) met puntentelling en 5,5-slaaggrenzen (`N = 0.5 / 1.0 / 1.5`). |
| `calculate_cvte_grade` | Officiële CvTE N-term cijferberekening (`1,0` t/m `10,0`). |
| `get_dataset_stats` | Uitgebreide statistieken van de hele vraagbank (examens, vragen, moeilijkheidsverdeling 1–10, jaren, uitwerkbijlagen, vakken/onderwerpen). |
| `get_account_stats` | Persoonlijke voortgang, voltooide vragen, gemiddelde scores per vak/onderwerp, aanbevolen zwakke onderwerpen en proefexamencijfers uit je Firebase-account. |
| `mark_question_completed` | Vink een gemaakte vraag (met score & notitie) direct af in je Firebase-account zodat het meteen op de website zichtbaar is. |

## Beschikbare MCP-prompts

- `vwo_tutor_session` — Start een Socratische VWO-bijlessessie met echte Examenblad-vragen (zonder het antwoord vooraf te verklappen).
- `grade_student_answer` — Kijkt jouw antwoord stap voor stap na aan de hand van de officiële CvTE-scorebolletjes.

---

## 1. Koppelen via `stdio` (Claude Desktop, Gemini CLI, Cursor, Antigravity)

Voeg dit blok toe aan je MCP-configuratie (bijv. `%APPDATA%\Claude\claude_desktop_config.json` voor Claude Desktop, `~/.gemini/settings.json` voor Gemini CLI, of `.cursor/mcp.json` voor Cursor):

```json
{
  "mcpServers": {
    "vwo-examentrainer": {
      "command": "npx",
      "args": ["tsx", "mcp/server.ts"],
      "cwd": "C:\\Users\\tim\\OneDrive\\code\\examen app",
      "env": {
        "EXAMENTRAINER_EMAIL": "jouw@email.nl",
        "EXAMENTRAINER_PASSWORD": "jouw-examentrainer-wachtwoord"
      }
    }
  }
}
```

> *`env` is optioneel: zonder `EXAMENTRAINER_EMAIL` / `EXAMENTRAINER_PASSWORD` werken alle 7 examen- & dataset-statistiektools al volledig. Met `env` kan de AI ook jouw persoonlijke account-voortgang (`get_account_stats`) uitlezen en voltooide vragen opslaan (`mark_question_completed`).*

## 2. Koppelen via Streamable HTTP (ChatGPT / remote MCP-clients)

Start de lokale HTTP MCP-server:

```powershell
npm run mcp:http
```

De server luistert vervolgens op:
- **MCP Endpoint:** `http://127.0.0.1:3100/mcp`
- *(Tip: voor ChatGPT web-connectors kun je deze poort tijdelijk openstellen via `cloudflared tunnel --url http://127.0.0.1:3100` of `ngrok http 3100` en de HTTPS-URL + `/mcp` invullen.)*
