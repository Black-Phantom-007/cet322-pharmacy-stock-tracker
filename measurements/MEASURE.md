# Measurements (Table 7 of the project description)

Measure every model **on the same VM, with nothing else heavy running**. Repeat each timing 3 times
and write down the average. Put screenshots of the outputs in the report.

```bash
sudo apt -y install bc        # needed by startup-time.sh
```

## 1. Time to start the service

From a stopped state to "page works with data" (`/health` returns `"db":"ok"`).

| Model | Stop first | Then measure |
|---|---|---|
| VM | `sudo systemctl stop pharmacy` | `bash measurements/startup-time.sh "sudo systemctl start pharmacy" http://localhost/health` |
| Containers | `docker stop pharmacy-app pharmacy-db` | `bash measurements/startup-time.sh "docker start pharmacy-db pharmacy-app" http://localhost:8080/health` |
| Kubernetes | `kubectl scale deploy pharmacy-app --replicas=0` | `bash measurements/startup-time.sh "kubectl scale deploy pharmacy-app --replicas=2" http://$(minikube ip):30080/health` |
| Hybrid | same as Kubernetes (with the hybrid Deployment applied) | same command |

Also note the time to start the whole platform once: booting the VM, and `time minikube start`.

## 2. Disk space used

| Model | Command | What to write down |
|---|---|---|
| VM | `sudo du -sh /opt/pharmacy /var/lib/postgresql` and `dpkg-query -Wf '${Installed-Size}\t${Package}\n' nodejs postgresql-16 nginx` | app + data + installed packages |
| Containers | `docker system df -v \| grep -E 'pharmacy\|postgres'` | image sizes + volume size |
| Kubernetes | `minikube ssh -- df -h /` and `minikube image ls --format table` | the minikube node disk + images |
| Hybrid | Kubernetes app images + VM database (`sudo du -sh /var/lib/postgresql`) | sum of both |

## 3. Memory used when idle

Wait one minute after start with no requests, then:

| Model | Command |
|---|---|
| VM | `ps -o rss=,comm= -C node,postgres,nginx \| awk '{s+=$1} END {print s/1024 " MB"}'` |
| Containers | `docker stats --no-stream pharmacy-app pharmacy-db` |
| Kubernetes | `kubectl top pods` (app + postgres), plus the cluster itself: `docker stats --no-stream minikube` |
| Hybrid | `kubectl top pods` (app only) + the VM's PostgreSQL: `ps -o rss= -C postgres \| awk '{s+=$1} END {print s/1024 " MB"}'` |

Also record `free -m` once per model: the cluster's own overhead is part of the comparison.

## 4. Behaviour when the application is stopped

Stop or kill the app and watch the page / `curl` for 30 seconds.

| Model | Test | What usually happens |
|---|---|---|
| VM | `sudo systemctl stop pharmacy` then `curl -i http://localhost/` | Nginx answers **502 Bad Gateway** until someone starts the service by hand. (A crash, `sudo pkill -9 -f "node server.js"`, is restarted by systemd.) |
| Containers | `docker stop pharmacy-app` | Port 8080 refuses connections until `docker start`. (A crash is restarted because of `--restart unless-stopped`.) |
| Kubernetes | `kubectl delete pod <app-pod>` | A new Pod is created within seconds, and the other replica keeps serving: **no downtime**. |
| Hybrid | `kubectl delete pod -l app=pharmacy-app` | Pods are recreated; the data on the VM is untouched. |

Use this loop to count failed requests during each test:

```bash
for i in $(seq 1 30); do curl -s -o /dev/null -w "%{http_code} " -m 1 <URL>/health; sleep 1; done; echo
```

## 5. Effort to run four copies of the application

Count the commands or steps, and time them.

| Model | How | Effort |
|---|---|---|
| VM | Clone the VM 3 times (or run 3 more processes on other ports) and add them to an Nginx `upstream` block | many manual steps, minutes to hours |
| Containers | `for p in 8081 8082 8083; do docker run -d --name app-$p --network pharmacy-net -e DB_HOST=pharmacy-db -e DB_PASSWORD="$DB_PASSWORD" -p $p:3000 pharmacy-app:1.0; done` | 3 more commands, each on its own port, and no shared address without a load balancer |
| Kubernetes | `kubectl scale deployment pharmacy-app --replicas=4` | **1 command**; the Service balances over the 4 Pods |
| Hybrid | same as Kubernetes | 1 command |

## Result table for the report

Copy `results-template.md` and fill it in.
