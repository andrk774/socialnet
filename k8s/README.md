# Kubernetes для socialnet

Рабочая конфигурация находится в [deploy/kubernetes-local](../deploy/kubernetes-local/README.md) для Docker Desktop и [deploy/kubernetes](../deploy/kubernetes/README.md) для сервера.

Эта папка подключает рабочую локальную конфигурацию через Kustomization, без дублирования сервисов. Перед первым запуском подготовьте образ и секреты по инструкции выше.

```powershell
kubectl kustomize k8s
kubectl --context docker-desktop apply --dry-run=server -k k8s
kubectl --context docker-desktop apply -k k8s
```

Используйте `-k k8s`, а не `-f k8s`. Исходные повреждённые манифесты сохранены в `drafts/*.yaml.txt` и не участвуют в развёртывании. Они содержали ошибки синтаксиса, неверные имена сервисов и настройки приложения. Публичный ingress этот набор не создаёт.

Проверка локального развёртывания:

```powershell
kubectl --context docker-desktop -n socialnet get deployments,pods,pvc
kubectl --context docker-desktop -n socialnet rollout status deployment/socialnet
kubectl --context docker-desktop -n socialnet logs deployment/socialnet -c api --tail=50
```

Локальный адрес: http://127.0.0.1:8080. Подключение поддерживает скрипт `deploy/kubernetes-local/forward.ps1` и скрытая задача Windows. Для публичного сервера нужны отдельные домен и HTTPS.
