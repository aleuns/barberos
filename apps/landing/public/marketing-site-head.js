(function () {
  var SITE_MAP = {
    main: {
      id: 'main',
      hostnames: ['turnogestor.com', 'www.turnogestor.com'],
      origin: 'https://turnogestor.com',
      productName: 'TurnoGestor',
      title: 'TurnoGestor | Turnos y gestión para profesionales',
      description: 'Una plataforma online para organizar turnos, profesionales, personas atendidas, servicios, cobros y operación por sucursal.'
    },
    salon: {
      id: 'salon',
      hostnames: ['turnosalon.com', 'www.turnosalon.com', 'barberos.fashion', 'www.barberos.fashion'],
      origin: 'https://turnosalon.com',
      productName: 'TurnoSalón',
      title: 'TurnoSalón | Gestión para salones, barberías y estética',
      description: 'Turnos, profesionales, clientes, ventas, caja, inventario y reportes para peluquerías, barberías, estética y bienestar.'
    },
    consulta: {
      id: 'consulta',
      hostnames: ['turnoconsulta.com', 'www.turnoconsulta.com'],
      origin: 'https://turnoconsulta.com',
      productName: 'TurnoConsulta',
      title: 'TurnoConsulta | Agenda y gestión para profesionales',
      description: 'Agenda, profesionales, pacientes o clientes, servicios y seguimiento para salud, salud mental, rehabilitación y consultas profesionales.'
    }
  };

  function getMeta(selector, attribute, name) {
    var element = document.head.querySelector(selector);
    if (!element) {
      element = document.createElement('meta');
      element.setAttribute(attribute, name);
      document.head.appendChild(element);
    }
    return element;
  }

  function getCanonical() {
    var element = document.head.querySelector('link[rel="canonical"]');
    if (!element) {
      element = document.createElement('link');
      element.setAttribute('rel', 'canonical');
      document.head.appendChild(element);
    }
    return element;
  }

  function removeLegacyImage(selector) {
    var element = document.head.querySelector(selector);
    if (element && /fashion-preview/i.test(element.getAttribute('content') || '')) {
      element.remove();
    }
  }

  var hostname = (window.location.hostname || '').toLowerCase().replace(/\.$/, '');
  var pathname = window.location.pathname || '/';
  var resolved = SITE_MAP.main;

  Object.keys(SITE_MAP).some(function (key) {
    var site = SITE_MAP[key];
    if (site.hostnames.indexOf(hostname) >= 0) {
      resolved = site;
      return true;
    }
    return false;
  });

  var canonicalUrl = resolved.origin + (pathname === '/' ? '/' : pathname);

  document.documentElement.dataset.marketingSite = resolved.id;
  document.title = resolved.title;
  getMeta('meta[name="description"]', 'name', 'description').setAttribute('content', resolved.description);
  getMeta('meta[property="og:site_name"]', 'property', 'og:site_name').setAttribute('content', resolved.productName);
  getMeta('meta[property="og:title"]', 'property', 'og:title').setAttribute('content', resolved.title);
  getMeta('meta[property="og:description"]', 'property', 'og:description').setAttribute('content', resolved.description);
  getMeta('meta[property="og:url"]', 'property', 'og:url').setAttribute('content', canonicalUrl);
  getMeta('meta[name="twitter:title"]', 'name', 'twitter:title').setAttribute('content', resolved.title);
  getMeta('meta[name="twitter:description"]', 'name', 'twitter:description').setAttribute('content', resolved.description);
  getCanonical().setAttribute('href', canonicalUrl);

  removeLegacyImage('meta[property="og:image"]');
  removeLegacyImage('meta[name="twitter:image"]');
})();