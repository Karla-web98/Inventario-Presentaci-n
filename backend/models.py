
from datetime import datetime, timezone

from sqlalchemy import Index, func

from backend.database import db


def ahora_utc():
    return datetime.now(timezone.utc)


class Contenedor(db.Model):
    __tablename__ = "contenedores"

    id = db.Column(db.String(100), primary_key=True)

    numero = db.Column(
        db.String(30),
        nullable=False
    )

    carrier = db.Column(db.String(120))
    estado = db.Column(db.String(50))
    ubicacion = db.Column(db.String(150))
    patio = db.Column(db.String(100))
    spot = db.Column(db.String(50))
    observaciones = db.Column(db.Text)

    operador = db.Column(db.String(120))
    fecha = db.Column(db.String(30))
    hora = db.Column(db.String(30))

    fecha_registro = db.Column(
        db.DateTime(timezone=True),
        default=ahora_utc
    )

    ultima_modificacion = db.Column(
    db.DateTime(timezone=True),
    nullable=True
    )

    datos_extra = db.Column(db.JSON, default=dict)

    fotografias = db.relationship(
        "Fotografia",
        back_populates="contenedor",
        lazy=True,
        cascade="all, delete-orphan"
    )

    __table_args__ = (
        Index(
            "uq_contenedores_numero_carrier",
            func.upper(func.btrim(numero)),
            func.upper(func.btrim(carrier)),
            unique=True
        ),
    )


class Fotografia(db.Model):
    __tablename__ = "fotografias"

    id = db.Column(db.String(100), primary_key=True)

    contenedor_id = db.Column(
        db.String(100),
        db.ForeignKey("contenedores.id"),
        nullable=False,
        index=True
    )

    categoria = db.Column(db.String(30), nullable=False)
    nombre = db.Column(db.String(255))
    url = db.Column(db.Text, nullable=False)
    public_id = db.Column(db.String(255))

    tipo_mime = db.Column(db.String(100))
    tamano_bytes = db.Column(db.Integer)
    orden = db.Column(db.Integer, default=0)

    fecha_subida = db.Column(
        db.DateTime(timezone=True),
        default=ahora_utc
    )

    contenedor = db.relationship(
        "Contenedor",
        back_populates="fotografias"
    )


class CorteHistorico(db.Model):
    __tablename__ = "historial_cortes"

    id = db.Column(db.String(100), primary_key=True)
    fecha = db.Column(db.String(30), nullable=False, unique=True)

    fecha_hora = db.Column(
        db.DateTime(timezone=True),
        default=ahora_utc
    )

    resumen = db.Column(db.JSON, nullable=False, default=dict)

    # Conserva una fotografía histórica del inventario.
    # Las imágenes se guardarán mediante sus URL, no como Base64.
    registros = db.Column(db.JSON, nullable=False, default=list)
class HistorialModificacion(db.Model):
    __tablename__ = "historial_modificaciones"

    id = db.Column(db.String(100), primary_key=True)

    contenedor_id = db.Column(
        db.String(100),
        nullable=False
    )

    numero = db.Column(
        db.String(30),
        nullable=False
    )

    perfil_actor = db.Column(
        db.String(30),
        nullable=False
    )

    actor_nombre = db.Column(db.String(120))

    fecha_hora = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=ahora_utc
    )

    cambios = db.Column(
        db.JSON,
        nullable=False,
        default=dict
    )

    __table_args__ = (
        Index(
            "idx_historial_modificaciones_contenedor",
            "contenedor_id"
        ),
        Index(
            "idx_historial_modificaciones_fecha",
            fecha_hora.desc()
        ),
    )


class SpotInventario(db.Model):
    __tablename__ = "spots_inventario"

    id = db.Column(db.String(100), primary_key=True)

    patio = db.Column(db.String(100), nullable=False)
    area = db.Column(db.String(30), nullable=False)

    # Número entero: 41 y 041 representan el mismo Spot.
    numero = db.Column(db.Integer, nullable=False)

    estado = db.Column(
        db.String(30),
        nullable=False,
        default="Sin revisar"
    )

    # Un contenedor solo puede ocupar un Spot a la vez.
    contenedor_id = db.Column(
        db.String(100),
        db.ForeignKey("contenedores.id"),
        nullable=True,
        unique=True
    )

    ultima_revision = db.Column(
        db.DateTime(timezone=True),
        nullable=True
    )

    revisado_por = db.Column(db.String(120))

    creado_en = db.Column(
        db.DateTime(timezone=True),
        default=ahora_utc,
        nullable=False
    )

    actualizado_en = db.Column(
        db.DateTime(timezone=True),
        default=ahora_utc,
        onupdate=ahora_utc,
        nullable=False
    )

    __table_args__ = (
        Index(
            "uq_spots_patio_area_numero",
            "patio",
            "area",
            "numero",
            unique=True
        ),
        Index(
            "idx_spots_estado",
            "estado"
        ),
    )


class MovimientoSpot(db.Model):
    __tablename__ = "historial_movimientos_spot"
    id = db.Column(db.String(100), primary_key=True)

    # Sin FK intencionalmente: el historial debe sobrevivir
    # aunque el contenedor deje de estar en el inventario.
    contenedor_id = db.Column(db.String(100))
    numero_contenedor = db.Column(db.String(30))
    carrier = db.Column(db.String(120))
    tipo_movimiento = db.Column(
        db.String(50),
        nullable=False
    )

    patio_anterior = db.Column(db.String(100))
    area_anterior = db.Column(db.String(30))
    spot_anterior = db.Column(db.Integer)
    patio_nuevo = db.Column(db.String(100))
    area_nueva = db.Column(db.String(30))
    spot_nuevo = db.Column(db.Integer)
    estado_anterior = db.Column(db.String(30))
    estado_nuevo = db.Column(db.String(30))
    actor_nombre = db.Column(db.String(120))
    actor_perfil = db.Column(db.String(30))
    observaciones = db.Column(db.Text)

    # Fotografías adicionales correspondientes al movimiento.
    fotografias = db.Column(
        db.JSON,
        nullable=False,
        default=list
    )

    fecha_hora = db.Column(
        db.DateTime(timezone=True),
        nullable=False,
        default=ahora_utc
    )
    __table_args__ = (
        Index(
            "idx_movimientos_spot_contenedor",
            "contenedor_id"
        ),
        Index(
            "idx_movimientos_spot_fecha",
            fecha_hora.desc()
        ),
        Index(
            "idx_movimientos_spot_origen",
            "patio_anterior",
            "area_anterior",
            "spot_anterior"
        ),
        Index(
            "idx_movimientos_spot_destino",
            "patio_nuevo",
            "area_nueva",
            "spot_nuevo"
        ),
    )