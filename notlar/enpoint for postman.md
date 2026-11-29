npm install fastify

curl http://localhost:3000/people

curl -s http://localhost:3000/people | jq '.[0]'

curl -s "http://localhost:3000/people?search=nev" | jq '.[].name'

curl -s "http://localhost:3000/people?search=xyz123" | jq

curl -s "http://localhost:3000/people?topic=giri%C5%9F&search=nev" | jq

curl -s "http://localhost:3000/people?topic=giri%C5%9Fim" | jq '.[].name'

curl -s "http://localhost:3000/people?search=ULU" | jq '.[].name'

curl -i "http://localhost:3000/people/nevzat-aydin"

curl -i "http://localhost:3000/people/olmayan-kisi"

curl -sG "http://localhost:3000/suggestions" \
 --data-urlencode "search=a" | jq

curl -s "http://localhost:3000/topics" | jq

curl -i "http://localhost:3000/people?search=Elon"

curl -i "http://localhost:3000/people?search=%20Elon%20"

curl -i "http://localhost:3000/people?search[]=Elon"

curl -i "http://localhost:3000/people?search%5B%5D=Elon"

curl -i http://localhost:3000/people/elon-musk

curl -i http://localhost:3000/people/olmayan-kisi

curl -i 'http://localhost:3000/people?search%5B%5D=Elon'
