"""Загрузка фото объектов: POST /api/v1/uploads/images/ (multipart, поле `file`) → {"url": "/media/..."}."""

import uuid

from django.core.files.storage import default_storage
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from PIL import Image, UnidentifiedImageError
from rest_framework import serializers
from rest_framework.parsers import MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from .permissions import ADMIN, AGENCY, role_permission

MAX_BYTES = 10 * 1024 * 1024
FORMATS = {"JPEG": "jpg", "PNG": "png", "WEBP": "webp"}


class ImageUploadSerializer(serializers.Serializer):
    file = serializers.FileField()

    def validate_file(self, f):
        if f.size > MAX_BYTES:
            raise serializers.ValidationError("Файл больше 10 МБ.")
        try:
            img = Image.open(f)
            img.verify()  # проверяем, что это действительно картинка, а не что-то с расширением .jpg
        except (UnidentifiedImageError, OSError) as exc:
            raise serializers.ValidationError("Это не изображение.") from exc
        if img.format not in FORMATS:
            raise serializers.ValidationError("Поддерживаются JPEG, PNG и WebP.")
        f.seek(0)
        f.ext = FORMATS[img.format]
        return f


class ImageUploadSerializerOut(serializers.Serializer):
    url = serializers.CharField()


class ImageUploadView(APIView):
    permission_classes = [role_permission(AGENCY, ADMIN)]
    parser_classes = [MultiPartParser]

    @extend_schema(request={"multipart/form-data": ImageUploadSerializer}, responses=ImageUploadSerializerOut)
    def post(self, request):
        s = ImageUploadSerializer(data=request.data)
        s.is_valid(raise_exception=True)
        f = s.validated_data["file"]
        name = default_storage.save(f"properties/{timezone.now():%Y/%m}/{uuid.uuid4().hex}.{f.ext}", f)
        return Response({"url": default_storage.url(name)}, status=201)
