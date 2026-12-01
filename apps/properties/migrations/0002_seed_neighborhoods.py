from django.db import migrations

MESSINA = ["Centro", "Annunziata", "Riviera Nord", "Ganzirri", "Gazzi", "Provinciale", "Giostra", "Camaro"]


def seed(apps, schema_editor):
    Neighborhood = apps.get_model("properties", "Neighborhood")
    for name in MESSINA:
        Neighborhood.objects.get_or_create(city="Messina", name=name)


class Migration(migrations.Migration):
    dependencies = [("properties", "0001_initial")]
    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
