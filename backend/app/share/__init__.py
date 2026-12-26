"""Selective sharing (Phase 5, SHR-01…SHR-04): the deterministic document, the frozen snapshot
behind a hashed token and the private ``/api/shares`` API.

Layout: ``documents`` (the document built from the note ids and its plain-text rendering),
``service`` (create / list / revoke / resolve / consume over ``shares``), ``router``
(``/api/shares``). Plan 05-04 adds the public therapist page (``/s/{token}``). The share never
writes a note and never carries a raw transcript, an original body, audio or AI questions.
"""
