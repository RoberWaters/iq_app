"""Crea un usuario estudiante de desarrollo con TODAS las practicas implementadas
asignadas y activas, para poder probar el flujo completo sin depender del seeder.

Uso (cwd = backend/):
    ../../venv/bin/python3 -m scripts.create_dev_user

Idempotente: si el usuario/seccion ya existen, los reutiliza/actualiza.
"""

import asyncio
from datetime import datetime, timedelta

import data.practices  # noqa: F401  (registra las practicas)
from sqlalchemy import select

from data.registry import get_all_practices, get_practice
from database import async_session, init_db
from models.section import Section
from models.section_practice import SectionPractice
from models.student import Student
from models.user import StudentProfile, User, UserRole
from services.auth_service import AuthService

# --- Parametros del usuario de desarrollo ---------------------------------
USERNAME = "dev.tester"
PASSWORD = "Dev12345"          # cumple: >=6 chars, con letra y numero
ACCOUNT_NUMBER = "9999001"     # debe ser numerico (se mapea a Student.student_code)
SECTION_CODE = "DEV-ALL"
FULL_NAME = "Dev Tester"
FIRST_NAME = "Dev"
FIRST_SURNAME = "Tester"


def _implemented_practice_ids() -> list[int]:
    ids = []
    for cfg in get_all_practices():
        if cfg.get("implemented"):
            ids.append(int(cfg["id"]))
    return sorted(ids)


async def main():
    await init_db()

    async with async_session() as db:
        svc = AuthService(db)

        # 1) Seccion DEV-ALL
        section = (
            await db.execute(select(Section).where(Section.code == SECTION_CODE))
        ).scalar_one_or_none()
        if section is None:
            section = Section(
                code=SECTION_CODE,
                description="Seccion de desarrollo (todas las practicas)",
                academic_year=str(datetime.utcnow().year),
                academic_period="DEV",
            )
            db.add(section)
            await db.flush()
            print(f"+ Seccion creada: {SECTION_CODE}")
        else:
            print(f"= Seccion existente: {SECTION_CODE}")

        # 2) Asignar TODAS las practicas implementadas, activas
        existing_sp = {
            sp.practice_id
            for sp in (
                await db.execute(
                    select(SectionPractice).where(
                        SectionPractice.section_id == section.id
                    )
                )
            ).scalars()
        }
        now = datetime.utcnow()
        for pid in _implemented_practice_ids():
            cfg = get_practice(pid) or {}
            if pid in existing_sp:
                # Asegurar que este activa
                sp = (
                    await db.execute(
                        select(SectionPractice).where(
                            SectionPractice.section_id == section.id,
                            SectionPractice.practice_id == pid,
                        )
                    )
                ).scalar_one()
                sp.status = "active"
                print(f"  = P{pid} ya asignada -> activa")
            else:
                db.add(
                    SectionPractice(
                        section_id=section.id,
                        practice_id=pid,
                        name=cfg.get("name") or f"Practica {pid}",
                        unit="Dev",
                        open_date=(now - timedelta(days=1)).date().isoformat(),
                        close_date=(now + timedelta(days=365)).date().isoformat(),
                        status="active",
                    )
                )
                print(f"  + P{pid} asignada (activa): {cfg.get('name')}")

        # 3) Registro en el roster (Student) -> el dashboard lo cruza por student_code
        student = (
            await db.execute(
                select(Student).where(
                    Student.section_id == section.id,
                    Student.student_code == int(ACCOUNT_NUMBER),
                )
            )
        ).scalar_one_or_none()
        if student is None:
            db.add(
                Student(
                    name=FULL_NAME,
                    student_code=int(ACCOUNT_NUMBER),
                    section_id=section.id,
                )
            )
            print(f"+ Roster: estudiante {ACCOUNT_NUMBER} agregado")
        else:
            print(f"= Roster: estudiante {ACCOUNT_NUMBER} ya existe")

        # 4) Usuario de login (sin forzar cambio de contrasena)
        user = await svc.get_user_by_username(USERNAME)
        if user is None:
            user = User(
                username=USERNAME,
                hashed_password=AuthService.get_password_hash(PASSWORD),
                role=UserRole.STUDENT,
                must_change_password=False,
                is_active=True,
            )
            db.add(user)
            await db.flush()
            db.add(
                StudentProfile(
                    user_id=user.id,
                    section=SECTION_CODE,
                    account_number=ACCOUNT_NUMBER,
                    first_name=FIRST_NAME,
                    first_surname=FIRST_SURNAME,
                )
            )
            print(f"+ Usuario creado: {USERNAME}")
        else:
            # Resetear contrasena y asegurar config de dev
            user.hashed_password = AuthService.get_password_hash(PASSWORD)
            user.must_change_password = False
            user.is_active = True
            print(f"= Usuario existente: {USERNAME} (contrasena reseteada)")

        await db.commit()

    print("\n" + "=" * 48)
    print("  USUARIO DE DESARROLLO LISTO")
    print("=" * 48)
    print(f"  Usuario:    {USERNAME}")
    print(f"  Contrasena: {PASSWORD}")
    print(f"  Seccion:    {SECTION_CODE}")
    print(f"  Practicas:  {_implemented_practice_ids()} (todas activas)")
    print("=" * 48)


if __name__ == "__main__":
    asyncio.run(main())
