#!/usr/bin/env python3
"""Generate the checked-in JSON-compatible OpenAPI YAML from controller/record signatures.
No Java dependencies; review descriptions after changing API behavior.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
JAVA = ROOT / 'src/main/java/io/github/hienpham0344/stayfinder'
SCHEMAS = {}
RECORDS = {}

def balanced(text, start, opening='(', closing=')'):
    depth = 0
    quoted = False
    escaped = False
    for pos in range(start, len(text)):
        char = text[pos]
        if char == '"' and not escaped: quoted = not quoted
        if not quoted:
            if char == opening: depth += 1
            if char == closing:
                depth -= 1
                if depth == 0: return pos
        escaped = char == '\\' and not escaped
    raise ValueError('Unbalanced signature')

def strip_annotations(text):
    while match := re.search(r'@[\w.]+', text):
        end = match.end()
        if end < len(text) and text[end] == '(': end = balanced(text, end) + 1
        text = text[:match.start()] + text[end:]
    return text.strip()

def split(text):
    parts, start, depth, paren = [], 0, 0, 0
    for pos, char in enumerate(text):
        if char == '<': depth += 1
        if char == '>': depth -= 1
        if char == '(': paren += 1
        if char == ')': paren -= 1
        if char == ',' and depth == 0 and paren == 0:
            parts.append(text[start:pos].strip()); start = pos + 1
    if text[start:].strip(): parts.append(text[start:].strip())
    return parts

for path in JAVA.rglob('*.java'):
    text = path.read_text()
    for record in re.finditer(r'public\s+record\s+(\w+)\s*\(', text):
        start = text.index('(', record.start())
        fields = text[start + 1:balanced(text, start)]
        name = record.group(1)
        qualified = name if name == path.stem else path.stem + '.' + name
        RECORDS[qualified] = fields

ENUMS = {'UserRole': ['CUSTOMER','PARTNER','ADMIN'], 'AccommodationStatus': ['PENDING','ACTIVE','INACTIVE'],
         'BookingStatus': ['PENDING','CONFIRMED','CANCELLED','COMPLETED'], 'PaymentStatus': ['PENDING','SUCCESS','FAILED','REFUNDED'],
         'RoomStatus': ['AVAILABLE','MAINTENANCE','UNAVAILABLE'], 'PriceProvider': ['STAYFINDER','BOOKING','AGODA'],
         'PartnerApplication.Status': ['PENDING','APPROVED','REJECTED']}

ERROR_CODES = re.findall(r'^\s+([A-Z][A-Z_]*)\("', (JAVA / 'common/exception/ErrorCode.java').read_text(), re.M)
for _path in sorted(JAVA.rglob('*.java')):
    if _path.stem == 'ErrorCode': continue
    for _enum in re.finditer(r'public\s+enum\s+(\w+)\s*\{([^;}]*)', _path.read_text()):
        _values = [v.strip() for v in _enum.group(2).split(',') if v.strip()]
        _qualified = _enum.group(1) if _enum.group(1) == _path.stem else _path.stem + '.' + _enum.group(1)
        ENUMS.setdefault(_qualified, _values)
        if sum(1 for q in ENUMS if q.rsplit('.',1)[-1] == _enum.group(1)) == 1: ENUMS.setdefault(_enum.group(1), _values)

def schema(kind):
    kind = re.sub(r'\s+', '', kind)
    if kind in ('double', 'Double'): return {'type': 'number', 'format': 'double'}
    kind = re.sub(r'(?:org|io|java)\.(?:[a-z][a-z0-9_]*\.)+', '', kind)
    if kind.startswith('ResponseEntity<'): return schema(kind[15:-1])
    if kind.startswith('ApiResponse<'):
        return {'type':'object','required':['code','message','result'],'properties':{
            'code':{'type':'string','enum':['SUCCESS']},'message':{'type':'string'},'result':schema(kind[12:-1])}}
    if kind.startswith(('List<','Collection<','Set<')):
        return {'type':'array','items':schema(kind[kind.index('<')+1:-1])}
    if kind.startswith('Page<'):
        return {'type':'object','required':['content','number','size','totalPages','totalElements'],'properties':{
            'content':{'type':'array','items':schema(kind[5:-1])},'number':{'type':'integer','description':'Zero-based page index'},
            'size':{'type':'integer'},'numberOfElements':{'type':'integer'},'first':{'type':'boolean'},'last':{'type':'boolean'},'empty':{'type':'boolean'},
            'totalPages':{'type':'integer'},'totalElements':{'type':'integer','format':'int64'}}}
    if kind.startswith('Map<'): return {'type':'object','additionalProperties':True}
    if kind in ENUMS: return {'type':'string','enum':ENUMS[kind]}
    basic = {'String':{'type':'string'},'UUID':{'type':'string','format':'uuid'},'LocalDate':{'type':'string','format':'date'},
             'Instant':{'type':'string','format':'date-time'},'BigDecimal':{'type':'number','description':'Whole VND for monetary fields'},
             'int':{'type':'integer','format':'int32'},'Integer':{'type':'integer','format':'int32'},
             'long':{'type':'integer','format':'int64'},'Long':{'type':'integer','format':'int64'},
             'boolean':{'type':'boolean'},'Boolean':{'type':'boolean'},'Void':{'nullable':True},'byte[]':{'type':'object'}}
    if kind in basic: return dict(basic[kind])
    if kind not in RECORDS:
        found = [name for name in RECORDS if name.rsplit('.',1)[-1] == kind]
        if len(found) == 1: kind = found[0]
    if kind in RECORDS:
        key = kind.replace('.','')
        if key not in SCHEMAS:
            SCHEMAS[key] = {'type':'object'}
            properties, required = {}, []
            for field in split(RECORDS[kind]):
                clean = strip_annotations(field)
                match = re.match(r'(.+)\s+(\w+)$', clean)
                if not match: raise ValueError(field)
                field_type, name = match.groups()
                properties[name] = schema(field_type)
                if any(tag in field for tag in ['@NotNull','@NotBlank']) or field_type in ['int','long','boolean','double']:
                    required.append(name)
                size = re.search(r'@Size\(([^)]*)\)',field)
                if size:
                    low, high = re.search(r'min\s*=\s*(\d+)',size.group(1)), re.search(r'max\s*=\s*(\d+)',size.group(1))
                    seq = field_type.startswith('List')
                    if low: properties[name]['minItems' if seq else 'minLength'] = int(low.group(1))
                    if high: properties[name]['maxItems' if seq else 'maxLength'] = int(high.group(1))
                if name == 'password' and 'maxLength' in properties[name] and properties[name]['maxLength'] == 72:
                    properties[name]['description'] = 'At most 72 UTF-8 bytes (bcrypt limit); multi-byte characters count per byte.'
                if minimum := re.search(r'@Min\((\d+)\)',field): properties[name]['minimum']=int(minimum.group(1))
                if maximum := re.search(r'@Max\((\d+)\)',field): properties[name]['maximum']=int(maximum.group(1))
            SCHEMAS[key] = {'type':'object','properties':properties}
            if required: SCHEMAS[key]['required']=required
        return {'$ref':'#/components/schemas/'+key}
    raise ValueError('Unknown DTO type: '+kind)

paths = {}
for path in JAVA.rglob('*Controller.java'):
    text = path.read_text()
    class_pos = text.index('public class ')
    base = re.search(r'@RequestMapping\("([^"]+)"\)',text[:class_pos])
    prefix = base.group(1) if base else ''
    for mapping in re.finditer(r'@(Get|Post|Put|Patch|Delete)Mapping(?:\("([^"]*)"\))?',text[class_pos:]):
        end = class_pos + mapping.end()
        method = re.search(r'public\s+(.+?)\s+(\w+)\s*\(',text[end:],re.S)
        if not method: raise ValueError(path)
        start = end+method.end()-1
        arguments = text[start+1:balanced(text,start)]
        route = prefix+(mapping.group(2) or '')
        http = mapping.group(1).lower()
        response = schema(method.group(1).strip())
        public = route in ['/api/auth/login','/api/auth/register','/api/payments/webhook/sepay','/api/recommendations'] or (http=='get' and route.startswith('/api/accommodations'))
        operation = {'operationId':path.stem+'_'+method.group(2),'tags':[path.stem.replace('Controller','')],
                     'security':[] if public else [{'BearerAuth':[]}], 'responses':{
                     '200':{'description':'Success','content':{'application/json':{'schema':response}}}}}
        params=[]
        for argument in split(arguments):
            clean=strip_annotations(argument)
            field=re.match(r'(.+)\s+(\w+)$',clean)
            if not field: raise ValueError(argument)
            kind,name=field.groups()
            if '@PathVariable' in argument or '@RequestParam' in argument or '@RequestHeader' in argument:
                location='path' if '@PathVariable' in argument else 'header' if '@RequestHeader' in argument else 'query'
                ann=re.search(r'@(PathVariable|RequestParam|RequestHeader)\("([^"]+)"\)',argument)
                wire=ann.group(2) if ann else name
                required=location=='path' or (location=='header' and 'required = false' not in argument) or (location=='query' and 'defaultValue' not in argument and not re.search(r'required\s*=\s*false',argument))
                parameter_schema = schema(kind)
                if location == 'query':
                    for annotation, bound in [('Min', 'minimum'), ('Max', 'maximum')]:
                        match = re.search(rf'@{annotation}\(\s*(?:value\s*=\s*)?(-?\d+)[lL]?\s*\)', argument)
                        if match:
                            parameter_schema[bound] = int(match.group(1))
                params.append({'name':wire,'in':location,'required':required,'schema':parameter_schema})
            elif '@RequestBody' in argument:
                operation['requestBody']={'required':not bool(re.search(r'required\s*=\s*false',argument)),
                    'content':{'application/json':{'schema':schema(kind)}}}
        if params: operation['parameters']=params
        if route.startswith('/api/admin'): operation['description']='Requires ADMIN. Monetary totals use VND. Versioned writes reject stale versions with 409.'
        elif route.startswith('/api/partner/'): operation['description']='Requires PARTNER; queries and writes are limited to owned properties.'
        if route=='/api/partner-applications' and http=='post': operation['description']='Requires CUSTOMER; pending retries return the current application.'
        if route=='/api/auth/logout': operation['description']='Revokes every token for the current account by incrementing auth_version.'
        if route=='/api/auth/register': operation['responses']['201']=operation['responses'].pop('200')
        if route=='/api/payments/webhook/sepay':
            operation['description']='SePay sandbox. HMAC-SHA256 of timestamp + period + exact raw body, signature prefixed sha256=. Timestamp window +/-300 seconds. Replays are idempotent; signed rejected transfers are retained for reconciliation.'
            SCHEMAS['SepayWebhookPayload']={'type':'object','required':['id','transferAmount','accountNumber','transferType'],'properties':{
                'id':{'type':'integer','format':'int64','minimum':1},'transferAmount':{'type':'integer','format':'int64','minimum':1},
                'code':{'type':'string','nullable':True,'description':'Payment code returned by payment creation. If absent, the code is extracted from transfer content.'},
                'content':{'type':'string','description':'Bank transfer content'},'accountNumber':{'type':'string'},'transferType':{'type':'string','enum':['in']}}}
            operation['requestBody']['content']['application/json']['schema']={'$ref':'#/components/schemas/SepayWebhookPayload'}
            operation['responses']['200']['content']['application/json']['schema']={'type':'object','required':['success'],'properties':{'success':{'type':'boolean','enum':[True]}}}
        codes = [('400','Invalid request'),('401','Authentication required or invalid webhook signature'),('403','Forbidden'),('404','Resource not found or outside ownership scope'),('409','State, uniqueness or optimistic-version conflict')]
        if route in ['/api/auth/login','/api/auth/register'] and http == 'post': codes.append(('429','Authentication rate limit exceeded'))
        for code,description in codes:
            operation['responses'][code]={'description':description,'content':{'application/json':{'schema':{'$ref':'#/components/schemas/ErrorResponse'}}}}
        if '429' in operation['responses']:
            operation['responses']['429']['headers']={'Retry-After':{'description':'Seconds until the client may retry','schema':{'type':'integer','format':'int32','minimum':1}}}
        paths.setdefault(route,{})[http]=operation
SCHEMAS['ErrorResponse']={'type':'object','required':['code','message','status'],'properties':{'code':{'type':'string'},'message':{'type':'string'},'status':{'type':'integer'},
    'diagnosticId':{'type':'string','description':'Optional correlation id for unexpected server errors; match it with server logs'}}}
SCHEMAS['ErrorResponse']['properties']['code']['enum']=ERROR_CODES
output={'openapi':'3.0.3','info':{'title':'StayFinder backend','version':'0.1.0','description':'CUSTOMER/PARTNER/ADMIN MVP. Single physical room per booking, VND, SePay sandbox. Legacy list routes remain compatible; prefer paginated routes.'},
        'servers':[{'url':'http://localhost:8080'}],'paths':dict(sorted(paths.items())),
        'components':{'securitySchemes':{'BearerAuth':{'type':'http','scheme':'bearer','bearerFormat':'JWT'}},'schemas':dict(sorted(SCHEMAS.items()))}}
rendered = json.dumps(output,ensure_ascii=False,indent=2)+'\n'
target = ROOT / 'docs/openapi.yaml'
if '--check' in sys.argv[1:]:
    current = target.read_text() if target.exists() else ''
    if current.encode() == rendered.encode():
        print('OpenAPI spec is in sync')
        sys.exit(0)
    import difflib
    diff = list(difflib.unified_diff(current.splitlines(), rendered.splitlines(), 'docs/openapi.yaml', 'generated', lineterm='', n=0))
    print('OpenAPI spec is out of sync with controllers/DTOs ('+str(len(diff))+' diff lines). First lines:', file=sys.stderr)
    print('\n'.join(diff[:20]), file=sys.stderr)
    print('Run: python3 Backend/scripts/generate-openapi.py', file=sys.stderr)
    sys.exit(1)
target.write_text(rendered)
print(f'OpenAPI: {len(paths)} paths, {sum(len(v) for v in paths.values())} operations, {len(SCHEMAS)} schemas')
