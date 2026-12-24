"""Contained AI (Phase 4, D-01…D-07): on-demand features behind one consent gate and three
guardrail layers (restricted prompt, deterministic validator, adversarial suite).

Layout: ``schemas`` (request/answer models), ``lexicons`` (PT-BR data), ``prompts`` (system
rules and per-task templates), ``guardrails`` (crisis detection and output validation),
``service`` (the pipeline and the SQL pre-filters), ``router`` (``/api/ai/*``). Providers live
in ``app.llm``. Nothing is written by this package except ``notes.ai_questions``.
"""
