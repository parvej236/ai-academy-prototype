"""What a role can be given. Every admin panel feature is one permission, and
"mentor.panel" opens the mentor panel. Everyone signed in has the student
dashboard; it needs no permission.

The catalogue lives in code because each key is checked by an endpoint.
Roles (rows in access_roles) pick from it; the admin panel shows it grouped.
"""

ALL = "*"  # the Super admin role: every permission, now and in future
MENTOR_PANEL = "mentor.panel"

SUPER_ADMIN_KEY = "super_admin"
MENTOR_KEY = "mentor"

# (group, [(key, label, what it allows)])
CATALOG: list[tuple[str, list[tuple[str, str, str]]]] = [
    (
        "Panels",
        [
            (MENTOR_PANEL, "Mentor panel", "Open the mentor panel: their students, reports and sessions. Mentors can also teach courses they're assigned to."),
        ],
    ),
    # grouped like the admin panel's sidebar
    (
        "Course management",
        [
            ("courses", "Courses", "Create, edit, publish and delete any course, see who is enrolled, manage categories and departments, and generate courses with AI."),
            ("live", "Live and video", "Schedule, run, edit and cancel live classes."),
            ("billing", "Subscriptions and billing", "See plans and payments, give and change subscriptions."),
        ],
    ),
    (
        "Drive",
        [
            ("documents", "Drive", "Upload, organise, rename, move and delete files and folders in the Drive."),
        ],
    ),
    (
        "Assessment",
        [
            ("lab", "Lab and simulator", "Manage lab cases."),
            ("questions", "Question bank", "Write and review questions."),
            ("exams", "Exams and grading", "Run exams and grade answers."),
            ("analytics", "Analytics", "See reports across the academy."),
        ],
    ),
    (
        "Users",
        [
            ("users", "Users", "Find, add, edit, suspend and close accounts, reset passwords, and give people roles."),
            ("roles", "Roles and permissions", "Create roles and choose what each role can do."),
        ],
    ),
    (
        "Book stall",
        [
            ("books", "Book stall", "Manage books, stock, orders and QR labels."),
        ],
    ),
    (
        "Learning and community",
        [
            ("community", "Community", "Moderate the community."),
            ("certificates", "Certificates", "Issue and revoke certificates."),
        ],
    ),
    (
        "Settings",
        [
            ("ai", "AI agents", "Set up the Gemini connection and AI agents."),
            ("security", "Security", "See the audit log and security settings."),
            ("notifications", "Notifications", "Send and manage notifications."),
            ("integrations", "Email and sign-in", "Set up the outgoing email (SMTP) and Google sign-in."),
        ],
    ),
]

KEYS: set[str] = {k for _, items in CATALOG for k, _, _ in items}
ADMIN_KEYS: set[str] = KEYS - {MENTOR_PANEL}


def expand(perms: set[str]) -> set[str]:
    """`*` means every permission."""
    return set(KEYS) if ALL in perms else perms & KEYS
