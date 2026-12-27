# Human Scoring Workflow

The historical sheet and key are both tracked. Reviewer access and provenance are unknown. Do not cite the historical summary as independent validation.

## Scientific Evaluation Protocol
To prevent confirmation bias:
1. Deliverables from all 3 modes (`single_agent`, `multi_no_debate`, `multi_debate`) are given random anonymized IDs (`BLIND-XXXXXX`).
2. Mode identities are stripped from the evaluation sheet and saved in a separate `private/key.json` file.
3. Reviewers evaluate deliverables across the standardized 5-dimension rubric (1.0 – 5.0 scale):
   - **Market Realism**: Sanity of TAM/SAM math and source citations.
   - **Internal Consistency**: Alignment between PRD personas, user stories, and tech stack.
   - **Architecture & Cost Feasibility**: Grounded cloud cost breakdown and infrastructure plausibility.
   - **Specificity**: Concrete user stories and KPIs vs. generic buzzwords.
   - **Risk Awareness**: Technical, security, and market threat modeling.

## New review batches

1. Prepare a private JSON array with one object per output. Include `idea_id`, `title`, `mode` and `deliverables_path`. Remove model and mode hints from the deliverables and their links.
2. Run `python -m eval.generate_human_csv path/to/manifest.json`. Each batch gets a new directory under `eval/results/human/`.
3. Share only `review.csv` and the anonymous deliverables with reviewers. Keep the directory and mapping private.
4. Save the filled sheet in the batch and run `python -m eval.merge_human eval/results/human/BATCH_ID`. The summary stays in that batch. Archive the original responses before merging again.
