"""Development seed for EduMind AI.

Creates a sample university with departments, courses, subjects, a demo teacher,
students, a processed study document, an assignment and a starter study plan.

Run from the repository root:
    py backend/scripts/seed.py            # idempotent
    py backend/scripts/seed.py --reset    # wipe and recreate (development only)
"""
from __future__ import annotations

import argparse
import sys
from datetime import date, datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "backend"))

from app.core.config import settings  # noqa: E402
from app.core.database import Base, SessionLocal, engine, init_db  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models import (  # noqa: E402
    AcademicSession,
    Assignment,
    Course,
    Department,
    Document,
    Notification,
    Quiz,
    Question,
    QuizAttempt,
    QuizResponse,
    Semester,
    StudentProfile,
    StudyPlan,
    StudyPlanTask,
    Subject,
    SubjectEnrollment,
    SyllabusUnit,
    TeacherProfile,
    User,
)
from app.services.rag import process_document  # noqa: E402

DEMO_PASSWORD = settings.seed_demo_password

SUBJECTS = [
    {
        "name": "Data Structures and Algorithms",
        "code": "CSE201",
        "semester": 3,
        "credits": 4,
        "color": "indigo",
        "description": "Core data structures, algorithm analysis and problem solving.",
        "units": [
            ("Introduction to Data Structures", ["Abstract data types", "Complexity analysis", "Asymptotic notation"]),
            ("Arrays and Linked Lists", ["Static and dynamic arrays", "Singly/doubly linked lists", "Applications"]),
            ("Stacks and Queues", ["LIFO and FIFO", "Implementation", "Expression evaluation"]),
            ("Trees and Graphs", ["Binary trees", "Traversals", "Graph representations", "BFS and DFS"]),
            ("Sorting and Searching", ["Merge sort", "Quick sort", "Binary search", "Complexity comparison"]),
        ],
    },
    {
        "name": "Database Management Systems",
        "code": "CSE202",
        "semester": 3,
        "credits": 4,
        "color": "blue",
        "description": "Relational modelling, SQL, normalization and transactions.",
        "units": [
            ("Database Fundamentals", ["DBMS architecture", "ER model", "Relational model"]),
            ("SQL and Relational Algebra", ["Joins", "Aggregation", "Subqueries"]),
            ("Normalization", ["Functional dependencies", "1NF to BCNF", "Decomposition"]),
            ("Transactions and Concurrency", ["ACID", "Locking", "Isolation levels"]),
            ("Indexing and Storage", ["B-trees", "Hashing", "Query optimization"]),
        ],
    },
    {
        "name": "Operating Systems",
        "code": "CSE203",
        "semester": 3,
        "credits": 3,
        "color": "violet",
        "description": "Processes, memory, scheduling, file systems and concurrency.",
        "units": [
            ("Operating System Overview", ["Kernel", "System calls", "OS structure"]),
            ("Process Management", ["Process states", "Scheduling", "Context switching"]),
            ("Synchronization", ["Semaphores", "Mutexes", "Deadlock"]),
            ("Memory Management", ["Paging", "Segmentation", "Virtual memory"]),
            ("File Systems", ["Inodes", "Directory structures", "Disk scheduling"]),
        ],
    },
    {
        "name": "Machine Learning Foundations",
        "code": "CSE310",
        "semester": 3,
        "credits": 4,
        "color": "fuchsia",
        "description": "Supervised and unsupervised learning with practical evaluation.",
        "units": [
            ("Introduction to Machine Learning", ["Learning paradigms", "Bias-variance", "Evaluation"]),
            ("Regression", ["Linear regression", "Gradient descent", "Regularization"]),
            ("Classification", ["Logistic regression", "Decision trees", "k-NN"]),
            ("Unsupervised Learning", ["k-means", "PCA", "Clustering metrics"]),
            ("Model Evaluation", ["Cross-validation", "Precision and recall", "ROC curves"]),
        ],
    },
    {
        "name": "Linear Algebra",
        "code": "MTH101",
        "semester": 3,
        "credits": 3,
        "color": "amber",
        "description": "Vector spaces, matrices, eigenvalues and applications.",
        "units": [
            ("Matrices and Systems", ["Gaussian elimination", "Rank", "Determinants"]),
            ("Vector Spaces", ["Basis", "Dimension", "Subspaces"]),
            ("Linear Transformations", ["Kernel and image", "Matrix representation"]),
            ("Eigenvalues and Eigenvectors", ["Diagonalization", "Applications"]),
        ],
    },
]

DSA_MATERIAL = """Data Structures and Algorithms — Unit 1 Study Notes

1. Abstract Data Type (ADT)
An abstract data type defines a logical model of data and the operations allowed on it, without
specifying the implementation. For example, a Stack ADT supports push, pop, peek and isEmpty.

2. Complexity Analysis
Time complexity describes how the running time grows with input size n. Space complexity describes
the extra memory used. Big-O gives an asymptotic upper bound; Omega gives a lower bound; Theta gives
a tight bound.

Common growth rates from fastest to slowest:
O(1) < O(log n) < O(n) < O(n log n) < O(n^2) < O(2^n).

3. Example: Binary Search
Binary search operates on a sorted array. It compares the target with the middle element and discards
half of the remaining search space each step. Time complexity is O(log n) and space complexity is O(1)
for the iterative version.

4. Example: Linked List Traversal
Traversing a singly linked list visits each node once, so it runs in O(n) time and O(1) extra space.
Random access is O(n), unlike arrays where it is O(1).

5. Important examination points
- Always state the input size and the operation being analysed.
- Explain best, average and worst cases separately.
- Amortized analysis matters for dynamic arrays: append is amortized O(1).
- Recursion uses stack space equal to recursion depth.
"""


def _get_or_create(db, model, defaults: dict | None = None, **filters):
    instance = db.query(model).filter_by(**filters).first()
    if instance:
        return instance, False
    instance = model(**filters, **(defaults or {}))
    db.add(instance)
    db.flush()
    return instance, True


def seed(reset: bool = False) -> None:
    if reset:
        print("Resetting database (development only)…")
        Base.metadata.drop_all(bind=engine)
    init_db()
    db = SessionLocal()
    try:
        existing = db.query(User).filter(User.email == "admin@edumind.ai").first()
        if existing:
            print("Seed data already present. Use --reset to rebuild.")
            return

        cs, _ = _get_or_create(db, Department, {"description": "Computer science and engineering"}, name="Computer Science & Engineering", code="CSE")
        math, _ = _get_or_create(db, Department, {"description": "Mathematical sciences"}, name="Mathematics", code="MATH")
        mgmt, _ = _get_or_create(db, Department, {"description": "Business and management"}, name="Management Studies", code="MGMT")

        btech, _ = _get_or_create(db, Course, {"department_id": cs.id, "degree_level": "Undergraduate"}, name="B.Tech Computer Science", code="BTECH-CSE")
        bsc, _ = _get_or_create(db, Course, {"department_id": math.id, "degree_level": "Undergraduate"}, name="B.Sc Data Science", code="BSC-DS")
        mba, _ = _get_or_create(db, Course, {"department_id": mgmt.id, "degree_level": "Postgraduate"}, name="Master of Business Administration", code="MBA")

        session, _ = _get_or_create(db, AcademicSession, {"start_year": 2025, "end_year": 2026, "is_current": True}, name="2025–26")
        for number in range(1, 9):
            _get_or_create(db, Semester, {"number": number, "academic_session_id": session.id, "is_active": True}, name=f"Semester {number}")

        admin = User(
            email="admin@edumind.ai",
            password_hash=hash_password(DEMO_PASSWORD),
            full_name="Dr. Meera Raghavan",
            role="admin",
            is_verified=True,
        )
        teacher = User(
            email="priya@edumind.ai",
            password_hash=hash_password(DEMO_PASSWORD),
            full_name="Prof. Priya Nair",
            role="teacher",
            is_verified=True,
        )
        teacher2 = User(
            email="arjun@edumind.ai",
            password_hash=hash_password(DEMO_PASSWORD),
            full_name="Prof. Arjun Deshmukh",
            role="teacher",
            is_verified=True,
        )
        student = User(
            email="aarav@student.edumind.ai",
            password_hash=hash_password(DEMO_PASSWORD),
            full_name="Aarav Sharma",
            role="student",
            is_verified=True,
        )
        student2 = User(
            email="sara@student.edumind.ai",
            password_hash=hash_password(DEMO_PASSWORD),
            full_name="Sara Iqbal",
            role="student",
            is_verified=True,
        )
        db.add_all([admin, teacher, teacher2, student, student2])
        db.flush()
        db.add(TeacherProfile(user_id=teacher.id, department_id=cs.id, designation="Associate Professor", employee_id="EMP-1001"))
        db.add(TeacherProfile(user_id=teacher2.id, department_id=cs.id, designation="Assistant Professor", employee_id="EMP-1002"))
        db.add(
            StudentProfile(
                user_id=student.id,
                university_name="EduMind Demo University",
                department_id=cs.id,
                course_id=btech.id,
                semester=3,
                enrollment_number="EDU2023CSE014",
            )
        )
        db.add(
            StudentProfile(
                user_id=student2.id,
                university_name="EduMind Demo University",
                department_id=cs.id,
                course_id=btech.id,
                semester=3,
                enrollment_number="EDU2023CSE015",
            )
        )

        subject_objects = []
        for index, info in enumerate(SUBJECTS):
            subject = Subject(
                name=info["name"],
                code=info["code"],
                description=info["description"],
                semester=info["semester"],
                credits=info["credits"],
                color=info["color"],
                department_id=cs.id if info["code"] != "MTH101" else math.id,
                course_id=bsc.id if info["code"] == "MTH101" else btech.id,
                teacher_id=teacher.id if index < 3 else teacher2.id,
                created_by=admin.id,
            )
            db.add(subject)
            db.flush()
            for number, (title, topics) in enumerate(info["units"], start=1):
                db.add(
                    SyllabusUnit(
                        subject_id=subject.id,
                        number=number,
                        title=title,
                        description=f"Understand {title.lower()} with worked examples and examination-style questions.",
                        topics=topics,
                        estimated_hours=6,
                    )
                )
            subject_objects.append(subject)

        dsa = subject_objects[0]
        dbms = subject_objects[1]
        os_subject = subject_objects[2]
        ml = subject_objects[3]
        for subject in (dsa, dbms, os_subject, ml):
            for student_user in (student, student2):
                db.add(SubjectEnrollment(subject_id=subject.id, student_id=student_user.id))

        # Processed study material (real file on disk, real extraction & chunks).
        upload_dir = settings.storage_dir / "documents"
        upload_dir.mkdir(parents=True, exist_ok=True)
        material_path = upload_dir / "seed-dsa-unit1.txt"
        material_path.write_text(DSA_MATERIAL, encoding="utf-8")
        doc = Document(
            owner_id=teacher.id,
            subject_id=dsa.id,
            unit_id=dsa.units[0].id,
            folder="Lecture Notes",
            original_filename="DSA-Unit1-Study-Notes.txt",
            stored_filename=material_path.name,
            file_path=str(material_path),
            mime_type="text/plain",
            file_type="txt",
            size_bytes=material_path.stat().st_size,
            status="processing",
        )
        db.add(doc)
        db.flush()

        assignment = Assignment(
            subject_id=dsa.id,
            teacher_id=teacher.id,
            title="Complexity analysis problem set",
            description="Analyse the time complexity of the five algorithms discussed in Unit 1 and justify each answer.",
            due_date=datetime.now(timezone.utc) + timedelta(days=4),
            max_marks=20,
        )
        db.add(assignment)

        # Starter study plan with real completion records for the demo student.
        plan = StudyPlan(
            student_id=student.id,
            title="Mid-semester preparation",
            exam_date=date.today() + timedelta(days=21),
            daily_hours=3,
            preferences={"preferred_time": "evening", "summary": "Balanced plan across core CSE subjects."},
        )
        db.add(plan)
        db.flush()
        task_specs = [
            ("Revise asymptotic notation and complexity", dsa.id, -3, 60, "revision"),
            ("Solve five linked-list problems", dsa.id, -2, 90, "practice"),
            ("Read normalization up to 3NF", dbms.id, -1, 60, "study"),
            ("Process scheduling practice set", os_subject.id, -1, 45, "practice"),
            ("Graph traversal walkthrough", dsa.id, 0, 75, "study"),
            ("SQL joins practice", dbms.id, 0, 60, "practice"),
            ("Mock quiz on Unit 1–2", dsa.id, 1, 60, "practice"),
            ("Review precision and recall", ml.id, 2, 60, "revision"),
        ]
        for title, subject_id, offset, duration, kind in task_specs:
            completed = offset < 0
            db.add(
                StudyPlanTask(
                    plan_id=plan.id,
                    subject_id=subject_id,
                    title=title,
                    scheduled_date=date.today() + timedelta(days=offset),
                    start_time="18:30",
                    duration_minutes=duration,
                    task_type=kind,
                    priority="high" if offset <= 1 else "medium",
                    completed=completed,
                    completed_at=datetime.now(timezone.utc) - timedelta(days=abs(offset)) if completed else None,
                )
            )

        quiz = Quiz(subject_id=dsa.id, unit_id=dsa.units[0].id, created_by=teacher.id, title="DSA Unit 1 — Checkpoint", difficulty="easy")
        db.add(quiz)
        db.flush()
        quiz_questions = [
            (
                "What is the time complexity of binary search on a sorted array of n elements?",
                ["O(1)", "O(log n)", "O(n)", "O(n log n)"],
                "O(log n)",
            ),
            (
                "Which data structure follows the Last-In-First-Out principle?",
                ["Queue", "Stack", "Linked list", "Graph"],
                "Stack",
            ),
            (
                "Amortized time per append in a dynamic array is O(1).",
                ["True", "False"],
                "True",
            ),
        ]
        for text, options, correct in quiz_questions:
            db.add(
                Question(
                    quiz_id=quiz.id,
                    subject_id=dsa.id,
                    unit_id=dsa.units[0].id,
                    text=text,
                    question_type="true_false" if len(options) == 2 else "mcq",
                    difficulty="easy",
                    marks=1,
                    options=options,
                    correct_answer=correct,
                    explanation="See DSA Unit 1 study notes.",
                )
            )
        db.flush()
        attempt = QuizAttempt(
            quiz_id=quiz.id,
            student_id=student.id,
            score=2,
            total=3,
            completed_at=datetime.now(timezone.utc) - timedelta(days=1),
        )
        db.add(attempt)

        db.add(
            Notification(
                user_id=student.id,
                title="New assignment in Data Structures",
                message="Complexity analysis problem set is due in 4 days.",
                kind="assignment",
                link="/assignments",
            )
        )
        db.add(
            Notification(
                user_id=teacher.id,
                title="Welcome to EduMind AI",
                message="Create a subject, add your syllabus units and upload lecture material to get started.",
                kind="info",
                link="/teacher",
            )
        )
        db.commit()

        # Index the seeded document after committing its row.
        process_document(doc.id)

        # Attach quiz responses after questions exist.
        db.refresh(attempt)
        db.commit()

        print("Seed complete.\n")
        print("Demo accounts (development only):")
        print(f"  Admin   : admin@edumind.ai / {DEMO_PASSWORD}")
        print(f"  Teacher : priya@edumind.ai / {DEMO_PASSWORD}")
        print(f"  Student : aarav@student.edumind.ai / {DEMO_PASSWORD}")
        print(f"  Student : sara@student.edumind.ai / {DEMO_PASSWORD}")
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--reset", action="store_true", help="Drop all tables first (development only)")
    args = parser.parse_args()
    seed(reset=args.reset)
