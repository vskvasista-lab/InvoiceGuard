# Four-minute demo script

Use a funded OpenAI API project and the real backend. Before recording, register a demo account, load the samples, and complete one quantity-mismatch run and one missing-delivery run in that account. Keep these saved runs available in History to cover provider latency during recording.

| Time | On screen | Narration |
| --- | --- | --- |
| 0:00–0:30 | Workspace and sample library | “Accounts payable has a supplier invoice, a purchase order and goods receipts. I want to know which lines need review and see the evidence before I record a decision.” Select **Quantity mismatch**, INV-102. Show the synthetic label. |
| 0:30–1:05 | Goal, Run investigation and generated plan | Enter “Compare billed quantities and prices with our purchase order and verified deliveries. Explain any amount requiring review.” Start the run. When Intake finishes, open its handoff and read one plan step from the actual result. |
| 1:05–1:50 | Execution trace and findings | Expand the actual order and delivery tool calls. Point to the invoice for 100 units, the receipt for 80, and the ₹500 unit price. Open the cited receipt. Show the calculation for 20 units × ₹500 = ₹10,000 requiring review. |
| 1:50–2:35 | Verification agent and recommendation | Expand Verification’s evidence retrieval and its separate calculation. Show the actual verdict and revision count. If a correction occurred, show the feedback and second investigation handoff. Describe only the route visible in this run. |
| 2:35–3:05 | Human approval and History | Add “Checked invoice, purchase order and receipt. Acknowledge the ₹10,000 exception.” Click **Approve** to record agreement with the recommendation. Reopen the run in History and show the saved note and trace. |
| 3:05–3:50 | Missing-delivery investigation | Open the completed INV-104 case from History. Expand the delivery lookup with its empty result. Show the undetermined amount, clarification request and unavailable approval. “We need the receipt before we can assess billed quantity.” |
| 3:50–4:00 | History | “Each decision is tied to the account, the source records and the investigation that produced it.” |

If live AI is unavailable, show the actual error and explain it. A fixture test can demonstrate software behavior when explicitly labeled as a test. Record the live agent demonstration after API access is available.
